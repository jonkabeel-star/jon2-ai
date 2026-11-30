import { createHash } from "node:crypto";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import ort from "onnxruntime-web";

const REVISION = "2d657b7c1806f4510e2276fb0e68b918a77f0e35";
const ROOT = `https://raw.githubusercontent.com/TigreGotico/text2tashkeel/${REVISION}/text2tashkeel/models`;
const FILES = {
  model: {
    name: "rawi_v2.int8.onnx",
    size: 2469528,
    gitBlobSha: "0d1b15d5eb49c853a110a37e92a571c80840c257",
  },
  vocab: {
    name: "rawi_v2.vocab.json",
    size: 3334,
    gitBlobSha: "093db57223e4787e9d96a4e9ea23d29f59139bc3",
  },
};

function gitBlobSha(bytes) {
  return createHash("sha1")
    .update(Buffer.concat([Buffer.from(`blob ${bytes.length}\0`), Buffer.from(bytes)]))
    .digest("hex");
}

async function fetchPinned(file) {
  const response = await fetch(`${ROOT}/${file.name}`);
  if (!response.ok) throw new Error(`Download failed for ${file.name}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length !== file.size) throw new Error(`Unexpected size for ${file.name}: ${bytes.length}`);
  const actual = gitBlobSha(bytes);
  if (actual !== file.gitBlobSha) throw new Error(`Integrity mismatch for ${file.name}: ${actual}`);
  return bytes;
}

function prepareInput(text, charToIdx) {
  const bare = [...text.normalize("NFD")]
    .filter((ch) => !/\\p{M}/u.test(ch) && !/\\p{So}/u.test(ch))
    .join("");
  const ids = [...bare].map((ch) => charToIdx[ch] ?? charToIdx["<UNK>"] ?? 1);
  return { bare, ids };
}

function decode(text, logits, dims, diacToIdx) {
  const chars = [...text];
  const classes = Object.entries(diacToIdx).reduce((map, [mark, id]) => {
    map[Number(id)] = mark;
    return map;
  }, {});
  const classCount = dims[2];
  let output = "";
  let markedLetters = 0;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const offset = i * classCount;
    let best = 0;
    for (let c = 1; c < classCount; c++) {
      if (logits[offset + c] > logits[offset + best]) best = c;
    }
    const mark = /\\p{L}/u.test(ch) ? (classes[best] ?? "") : "";
    if (mark) markedLetters++;
    output += ch + mark;
  }
  return { text: output.normalize("NFC"), markedLetters };
}

async function main() {
  const started = performance.now();
  const [modelBytes, vocabBytes] = await Promise.all([
    fetchPinned(FILES.model),
    fetchPinned(FILES.vocab),
  ]);
  const vocab = JSON.parse(vocabBytes.toString("utf8"));
  if (!vocab.char_to_idx || !vocab.diac_to_idx) throw new Error("Rawi vocabulary schema is invalid.");

  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = join(process.cwd(), "node_modules", "onnxruntime-web", "dist") + "/";
  const session = await ort.InferenceSession.create(
    new Uint8Array(modelBytes),
    { executionProviders: ["wasm"], graphOptimizationLevel: "all" },
  );

  try {
    if (!session.inputNames.includes("input") || !session.outputNames.includes("output")) {
      throw new Error(`Unexpected ONNX signature: inputs=${session.inputNames}; outputs=${session.outputNames}`);
    }

    const samples = [
      "بسم الله الرحمن الرحيم",
      "هذا اختبار لجودة النطق العربي.",
      "مرحبا بك في جون تو، سنختبر وضوح الكلمات.",
    ];
    const reports = [];
    for (const source of samples) {
      const { bare, ids } = prepareInput(source, vocab.char_to_idx);
      if (!ids.length) throw new Error("Tokenizer produced an empty sequence.");
      const tensor = new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]);
      const result = await session.run({ input: tensor });
      const output = result.output;
      if (!output || output.dims.length !== 3 || output.dims[0] !== 1 || output.dims[1] !== ids.length || output.dims[2] !== 75) {
        throw new Error(`Unexpected logits shape for sample: ${JSON.stringify(output?.dims)}`);
      }
      const decoded = decode(bare, output.data, output.dims, vocab.diac_to_idx);
      if (![...output.data].every(Number.isFinite)) throw new Error("ONNX output contains non-finite values.");
      if (source.startsWith("بسم") && decoded.markedLetters === 0) {
        throw new Error("The reference Arabic sentence received no diacritic predictions.");
      }
      reports.push({
        inputCharacters: [...source].length,
        modelCharacters: ids.length,
        predictedMarkedLetters: decoded.markedLetters,
        outputShape: output.dims,
        outputPreview: decoded.text,
      });
      tensor.dispose?.();
      for (const value of Object.values(result)) value.dispose?.();
    }

    console.log(JSON.stringify({
      status: "rawi_v2_int8_onnx_wasm_compatibility_passed",
      modelBytes: modelBytes.length,
      vocabBytes: vocabBytes.length,
      runtime: "onnxruntime-web",
      provider: "wasm",
      elapsedMs: Math.round(performance.now() - started),
      samples: reports,
    }, null, 2));
  } finally {
    await session.release();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
