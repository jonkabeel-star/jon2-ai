import { NabraTTS } from "../voice/vendor/nabra-tts.js";
import { enhanceSpeechPcm } from "../voice/audio-quality.js";

const text = "السَّلَامُ عَلَيْكُمْ. أَهْلًا بِكُمْ فِي جُون ٢.";
const wasmPaths = new URL("../voice/vendor/ort/", import.meta.url).href;
let tts;

try {
  tts = await NabraTTS.load({
    dtype: "fp32",
    device: "wasm",
    worker: false,
    cache: false,
    wasmPaths,
  });

  const phonemes = await tts.phonemize(text);
  if (!Array.isArray(phonemes) || phonemes.every((part) => !String(part).trim())) {
    throw new Error("Arabic phonemizer returned no phonemes.");
  }

  const result = await tts.generate(text);
  const audio = result.audio;
  const sampleRate = result.sampleRate;
  if (!(audio instanceof Float32Array) || audio.length < sampleRate * 0.25) {
    throw new Error("TTS returned an empty or too-short PCM buffer.");
  }

  let peak = 0;
  let sumSquares = 0;
  for (const sample of audio) {
    if (!Number.isFinite(sample)) throw new Error("TTS returned non-finite PCM samples.");
    peak = Math.max(peak, Math.abs(sample));
    sumSquares += sample * sample;
  }
  const rms = Math.sqrt(sumSquares / audio.length);
  if (peak < 0.00001 || rms < 0.000001) {
    throw new Error(`TTS returned silent audio (peak=${peak}, rms=${rms}).`);
  }

  const conditioned = enhanceSpeechPcm(audio, sampleRate);
  const wav = tts.toWav(conditioned.audio);
  const header = new Uint8Array(await wav.arrayBuffer());
  const riff = String.fromCharCode(...header.slice(0, 4));
  const wave = String.fromCharCode(...header.slice(8, 12));
  if (riff !== "RIFF" || wave !== "WAVE" || wav.size <= 44) {
    throw new Error("WAV encoding failed its RIFF/WAVE validation.");
  }

  console.log(JSON.stringify({
    status: "speech_pcm_quality_verified",
    device: tts.device,
    sampleRate,
    durationSeconds: Number((audio.length / sampleRate).toFixed(2)),
    rawPeak: Number(peak.toFixed(6)),
    rawRms: Number(rms.toFixed(6)),
    conditionedPeak: Number(conditioned.after.peak.toFixed(6)),
    conditionedRms: Number(conditioned.after.rms.toFixed(6)),
    dcOffsetRemoved: Number(conditioned.dcRemoved.toFixed(6)),
    appliedGain: Number(conditioned.gain.toFixed(4)),
    wavBytes: wav.size,
    phonemeChunks: phonemes.length,
  }, null, 2));
} catch (error) {
  console.error("Voice audio smoke test failed:", error);
  process.exitCode = 1;
} finally {
  await tts?.dispose();
}
