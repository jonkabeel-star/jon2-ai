import { NabraTTS } from "../voice/vendor/nabra-tts.js";
import { enhanceSpeechPcm, encodeVerifiedPcm16Wav } from "../voice/audio-quality.js";

// Regression coverage for representative Arabic text shapes. These checks verify
// phonemizer output and valid audible PCM/WAV; they do not score human naturalness.
const samples = [
  { label: "فصحى مشكولة", text: "السَّلَامُ عَلَيْكُمْ. أَهْلًا بِكُمْ فِي جُون ٢." },
  { label: "مصري يومي", text: "أهلاً بيك، عامل إيه؟ النهارده هنجرّب جودة الصوت العربي في جون تو." },
  { label: "فصحى وجمل طويلة", text: "يسعدنا أن نرحّب بكم في استوديو جون تو. نعمل الآن على تحسين وضوح النطق، مع الحفاظ على هدوء الصوت وتوازن مستواه، ومن دون تغيير معنى النص." },
  { label: "ترقيم ووقفات", text: "لحظة... هل الصوت واضح؟ نعم! خُذ نفسًا، ثم أكمل القراءة بهدوء." },
  { label: "أرقام وتاريخ", text: "الاختبار رقم ١٢، بتاريخ ٣٠ نوفمبر ٢٠٢٦، والنتيجة تُراجع قبل اعتمادها." },
  { label: "تعليمات مصرية", text: "خلّينا نسمع الجملة دي للآخر، وبعدها نراجع وضوح الحروف والوقفات من غير ما نستعجل." }
];
const wasmPaths = new URL("../voice/vendor/ort/", import.meta.url).href;
const rawiRoot = "https://raw.githubusercontent.com/TigreGotico/text2tashkeel/2d657b7c1806f4510e2276fb0e68b918a77f0e35/text2tashkeel/models";
let tts;

try {
  tts = await NabraTTS.load({
    dtype: "fp32",
    device: "wasm",
    worker: false,
    cache: false,
    wasmPaths,
    diacritizerModelUrl: rawiRoot + "/rawi_v2.int8.onnx",
    diacritizerVocabUrl: rawiRoot + "/rawi_v2.vocab.json",
  });
  if (!tts.diacritizerAvailable) throw new Error("Rawi-v2 failed to load inside Nabra's existing ONNX Runtime Web context.");

  const reports = [];
  for (const sample of samples) {
    const phonemes = await tts.phonemize(sample.text);
    if (!Array.isArray(phonemes) || phonemes.every((part) => !String(part).trim())) {
      throw new Error("Arabic phonemizer returned no phonemes for " + sample.label + ".");
    }

    const result = await tts.generate(sample.text);
    const audio = result.audio;
    const sampleRate = Number(result.sampleRate);
    if (!(audio instanceof Float32Array) || !Number.isFinite(sampleRate) || sampleRate < 8000 || audio.length < sampleRate * 0.25) {
      throw new Error("TTS returned invalid or too-short PCM for " + sample.label + ".");
    }

    const conditioned = enhanceSpeechPcm(audio, sampleRate);
    if (conditioned.after.peak > 0.98 || conditioned.after.rms < 0.000001) {
      throw new Error("Conditioned speech failed its signal-quality gate for " + sample.label + ".");
    }

    const wav = encodeVerifiedPcm16Wav(conditioned.audio, sampleRate);
    const header = new Uint8Array(await wav.arrayBuffer());
    const riff = String.fromCharCode(...header.slice(0, 4));
    const wave = String.fromCharCode(...header.slice(8, 12));
    const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
    let payloadPeak = 0;
    let payloadSquares = 0;
    for (let offset = 44; offset + 1 < header.length; offset += 2) {
      const sampleValue = Math.abs(view.getInt16(offset, true));
      if (sampleValue > payloadPeak) payloadPeak = sampleValue;
      payloadSquares += sampleValue * sampleValue;
    }
    const payloadRms = Math.sqrt(payloadSquares / Math.max(1, (header.length - 44) / 2));
    if (riff !== "RIFF" || wave !== "WAVE" || wav.size <= 44 || payloadPeak < 1 || payloadRms < 1) {
      throw new Error("WAV encoding failed validation for " + sample.label + ".");
    }

    reports.push({
      label: sample.label,
      sampleRate,
      durationSeconds: Number(conditioned.after.durationSeconds.toFixed(2)),
      rawPeak: Number(conditioned.before.peak.toFixed(6)),
      rawRms: Number(conditioned.before.rms.toFixed(6)),
      conditionedPeak: Number(conditioned.after.peak.toFixed(6)),
      conditionedRms: Number(conditioned.after.rms.toFixed(6)),
      wavPayloadPeak: payloadPeak,
      wavPayloadRms: Number(payloadRms.toFixed(2)),
      dcOffsetRemoved: Number(conditioned.dcRemoved.toFixed(6)),
      appliedGain: Number(conditioned.gain.toFixed(4)),
      wavBytes: wav.size,
      phonemeChunks: phonemes.length
    });
  }

  console.log(JSON.stringify({
    status: "arabic_speech_pcm_quality_verified",
    backend: tts.device,
    diacritizerAvailable: tts.diacritizerAvailable,
    samplesPassed: reports.length,
    reports
  }, null, 2));
  if (reports.length !== samples.length) throw new Error("Not all Arabic speech quality samples passed.");
} catch (error) {
  console.error("Voice audio smoke test failed:", error);
  process.exitCode = 1;
} finally {
  await tts?.dispose();
}
