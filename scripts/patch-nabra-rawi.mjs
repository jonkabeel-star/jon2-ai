import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const UPSTREAM_REVISION = "2d657b7c1806f4510e2276fb0e68b918a77f0e35";
const MODEL_ROOT = `https://raw.githubusercontent.com/TigreGotico/text2tashkeel/${UPSTREAM_REVISION}/text2tashkeel/models`;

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
  license: {
    name: "RAWI-APACHE-2.0.txt",
    url: `https://raw.githubusercontent.com/TigreGotico/text2tashkeel/${UPSTREAM_REVISION}/LICENSE`,
    size: 11666,
    gitBlobSha: "b342c24312266a792781517593384b0746a9659f",
  },
};

function replaceOnce(source, needle, replacement, label) {
  const first = source.indexOf(needle);
  if (first < 0 || source.indexOf(needle, first + needle.length) >= 0) {
    throw new Error(`Nabra patch anchor missing or ambiguous: ${label}`);
  }
  return source.slice(0, first) + replacement + source.slice(first + needle.length);
}

async function patchFile(root, path, patches) {
  const fullPath = join(root, path);
  let source = await readFile(fullPath, "utf8");
  for (const [needle, replacement, label] of patches) {
    source = replaceOnce(source, needle, replacement, `${path}: ${label}`);
  }
  await writeFile(fullPath, source);
}

export async function patchNabraSource(sourceDir) {
  await patchFile(sourceDir, "src/types.ts", [
    ["file: 'model' | 'voice';", "file: 'model' | 'voice' | 'diacritizer';", "progress file union"],
    ["  /** Self-host the voice pack (raw float32 [510, 256]). */\n  voiceUrl?: string;", "  /** Self-host the voice pack (raw float32 [510, 256]). */\n  voiceUrl?: string;\n  /** Self-hosted Rawi-v2 INT8 Arabic diacritizer (optional). */\n  diacritizerModelUrl?: string;\n  /** Vocabulary paired with the Rawi-v2 ONNX model. */\n  diacritizerVocabUrl?: string;", "load option URLs"],
    ["  voiceUrl?: string;\n  wasmPaths?: string;", "  voiceUrl?: string;\n  diacritizerModelUrl?: string;\n  diacritizerVocabUrl?: string;\n  wasmPaths?: string;", "engine config URLs"],
  ]);

  await patchFile(sourceDir, "src/tts.ts", [
    ["interface Backend {\n  device: 'webgpu' | 'wasm';", "interface Backend {\n  device: 'webgpu' | 'wasm';\n  diacritizerAvailable: boolean;", "backend status"],
    ["    device: engine.device,\n    stream:", "    device: engine.device,\n    diacritizerAvailable: engine.diacritizerAvailable,\n    stream:", "direct backend status"],
    ["  const ready = new Promise<'webgpu' | 'wasm'>((resolve, reject) => {", "  const ready = new Promise<{ device: 'webgpu' | 'wasm'; diacritizerAvailable: boolean }>((resolve, reject) => {", "worker ready result type"],
    ["      else if (msg.type === 'ready') resolve(msg.device);", "      else if (msg.type === 'ready') resolve({ device: msg.device, diacritizerAvailable: msg.diacritizerAvailable });", "worker ready payload"],
    ["  let device: 'webgpu' | 'wasm';\n  try {\n    device = await ready;", "  let device: 'webgpu' | 'wasm';\n  let diacritizerAvailable = false;\n  try {\n    const readyInfo = await ready;\n    device = readyInfo.device;\n    diacritizerAvailable = readyInfo.diacritizerAvailable;", "worker ready unpack"],
    ["  return {\n    device,\n    async *stream(text, speed) {", "  return {\n    device,\n    diacritizerAvailable,\n    async *stream(text, speed) {", "worker backend status"],
    ["      voiceUrl: options.voiceUrl && new URL(options.voiceUrl, globalThis.location?.href).href,\n      wasmPaths:", "      voiceUrl: options.voiceUrl && new URL(options.voiceUrl, globalThis.location?.href).href,\n      diacritizerModelUrl: options.diacritizerModelUrl && new URL(options.diacritizerModelUrl, globalThis.location?.href).href,\n      diacritizerVocabUrl: options.diacritizerVocabUrl && new URL(options.diacritizerVocabUrl, globalThis.location?.href).href,\n      wasmPaths:", "load config URLs"],
    ["  get device(): 'webgpu' | 'wasm' {\n    return this.backend.device;\n  }", "  get device(): 'webgpu' | 'wasm' {\n    return this.backend.device;\n  }\n\n  /** Whether the optional local Arabic diacritizer loaded successfully. */\n  get diacritizerAvailable(): boolean {\n    return this.backend.diacritizerAvailable;\n  }", "public status getter"],
  ]);

  await patchFile(sourceDir, "src/protocol.ts", [
    ["{ type: 'ready'; device: 'webgpu' | 'wasm' }", "{ type: 'ready'; device: 'webgpu' | 'wasm'; diacritizerAvailable: boolean }", "ready protocol"],
  ]);

  await patchFile(sourceDir, "src/worker.ts", [
    ["post({ type: 'ready', device: engine.device });", "post({ type: 'ready', device: engine.device, diacritizerAvailable: engine.diacritizerAvailable });", "worker ready status"],
  ]);

  await patchFile(sourceDir, "src/engine.ts", [
    ["import { fetchCached } from './cache';", "import { fetchCached } from './cache';\nimport { RawiV2Diacritizer } from './rawi';", "Rawi import"],
    ["    private config: EngineConfig,\n    readonly device: 'webgpu' | 'wasm',", "    private config: EngineConfig,\n    readonly device: 'webgpu' | 'wasm',\n    private diacritizer: RawiV2Diacritizer | null,", "engine constructor"],
    ["    return new Engine(session, voice, config, used);", "    let diacritizer: RawiV2Diacritizer | null = null;\n    if (config.diacritizerModelUrl && config.diacritizerVocabUrl) {\n      try {\n        diacritizer = await RawiV2Diacritizer.create(config.diacritizerModelUrl, config.diacritizerVocabUrl, config.cache, (loaded, total) => onProgress?.({ file: 'diacritizer', loaded, total }));\n      } catch (error) {\n        console.warn('nabra-tts: optional Rawi-v2 diacritizer unavailable; using original text.', error);\n      }\n    }\n    return new Engine(session, voice, config, used, diacritizer);", "optional model load"],
    ["  prepare(text: string, diacritize?: (text: string) => Promise<string>): Promise<Chunk[]> {\n    return prepare(text, { diacritize, normalize: this.config.normalize });\n  }", "  get diacritizerAvailable(): boolean {\n    return this.diacritizer !== null;\n  }\n\n  prepare(text: string, diacritize?: (text: string) => Promise<string>): Promise<Chunk[]> {\n    const automatic = this.diacritizer\n      ? async (value: string) => {\n          try { return await this.diacritizer!.diacritize(value); }\n          catch (error) { console.warn('nabra-tts: Rawi-v2 inference failed; using original text.', error); return value; }\n        }\n      : undefined;\n    return prepare(text, { diacritize: diacritize ?? automatic, normalize: this.config.normalize });\n  }", "automatic diacritization"],
    ["  async dispose(): Promise<void> {\n    await this.session.release();\n  }", "  async dispose(): Promise<void> {\n    await this.diacritizer?.dispose();\n    await this.session.release();\n  }", "release both sessions"],
  ]);

  const rawiSource = `import * as ort from 'onnxruntime-web';
import { fetchCached } from './cache';

const isMark = (value: string) => /\\p{M}/u.test(value);
const isSymbol = (value: string) => /\\p{So}/u.test(value);
const isLetter = (value: string) => /\\p{L}/u.test(value);
const isTashkeel = (value: string) => /[ً-ْٰ]/u.test(value);
const isAllowedTashkeel = (value: string) => [...value].every((mark) => /[ً-ْٰ]/u.test(mark));

export class RawiV2Diacritizer {
  private constructor(
    private session: ort.InferenceSession,
    private charToIdx: Record<string, number>,
    private classToMark: string[],
  ) {}

  static async create(modelUrl: string, vocabUrl: string, cache: boolean, onProgress?: (loaded: number, total: number) => void): Promise<RawiV2Diacritizer> {
    const [modelBytes, vocabBytes] = await Promise.all([
      fetchCached(modelUrl, cache, onProgress),
      fetchCached(vocabUrl, cache),
    ]);
    const vocab = JSON.parse(new TextDecoder().decode(vocabBytes));
    if (!vocab?.char_to_idx || !vocab?.diac_to_idx) throw new Error('Invalid Rawi-v2 vocabulary.');
    const classToMark: string[] = [];
    for (const [mark, id] of Object.entries(vocab.diac_to_idx)) classToMark[Number(id)] = mark;
    const session = await ort.InferenceSession.create(modelBytes, {
      executionProviders: ['wasm'],
      logSeverityLevel: 3,
    });
    if (!session.inputNames.includes('input') || !session.outputNames.includes('output')) {
      await session.release();
      throw new Error('Unexpected Rawi-v2 ONNX input/output signature.');
    }
    return new RawiV2Diacritizer(session, vocab.char_to_idx, classToMark);
  }

  async diacritize(text: string): Promise<string> {
    const original = [...text.normalize('NFD')];
    const bare = original.filter((ch) => !isMark(ch) && !isSymbol(ch));
    if (!bare.length) return text;
    const ids = bare.map((ch) => this.charToIdx[ch] ?? this.charToIdx['<UNK>'] ?? 1);
    const input = new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]);
    const result = await this.session.run({ input });
    const logits = result.output;
    if (!logits || logits.dims.length !== 3 || logits.dims[0] !== 1 || logits.dims[1] !== ids.length || logits.dims[2] !== 75) {
      input.dispose?.();
      for (const tensor of Object.values(result)) tensor.dispose?.();
      throw new Error('Unexpected Rawi-v2 logits shape.');
    }

    const values = logits.data as Float32Array;
    let output = '';
    let modelIndex = 0;
    for (let i = 0; i < original.length; i++) {
      const ch = original[i];
      if (isMark(ch) || isSymbol(ch)) {
        output += ch;
        continue;
      }
      const offset = modelIndex * 75;
      let best = 0;
      for (let cls = 1; cls < 75; cls++) {
        if (values[offset + cls] > values[offset + best]) best = cls;
      }
      modelIndex++;
      let hasHumanMark = false;
      for (let j = i + 1; j < original.length && isMark(original[j]); j++) {
        if (isTashkeel(original[j])) { hasHumanMark = true; break; }
      }
      if (isLetter(ch) && !hasHumanMark) {
        const mark = this.classToMark[best] ?? '';
        if (isAllowedTashkeel(mark)) output += ch + mark;
        else output += ch;
      } else {
        output += ch;
      }
    }

    input.dispose?.();
    for (const tensor of Object.values(result)) tensor.dispose?.();
    return output.normalize('NFC');
  }

  async dispose(): Promise<void> {
    await this.session.release();
  }
}
`;
  await writeFile(join(sourceDir, "src", "rawi.ts"), rawiSource);
}

function gitBlobSha(bytes) {
  return createHash("sha1")
    .update(Buffer.concat([Buffer.from(`blob ${bytes.length}\0`), Buffer.from(bytes)]))
    .digest("hex");
}

export async function downloadRawiAssets(outputDir) {
  await mkdir(outputDir, { recursive: true });
  for (const file of Object.values(FILES)) {
    const response = await fetch(file.url ?? `${MODEL_ROOT}/${file.name}`);
    if (!response.ok) throw new Error(`Rawi asset download failed: ${file.name} HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length !== file.size || gitBlobSha(bytes) !== file.gitBlobSha) {
      throw new Error(`Rawi asset integrity check failed: ${file.name}`);
    }
    await writeFile(join(outputDir, file.name), bytes);
    console.log(`Verified and staged ${file.name} (${bytes.length} bytes).`);
  }
}
