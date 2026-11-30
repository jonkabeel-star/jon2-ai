/**
 * Local-only speech conditioning: validates PCM, removes DC bias,
 * applies gentle dynamic compression, safe normalization and edge fades.
 */
export function inspectSpeechPcm(audio, sampleRate) {
  if (!(audio instanceof Float32Array)) throw new TypeError("PCM must be Float32Array.");
  if (!Number.isFinite(sampleRate) || sampleRate < 8000) throw new RangeError("Invalid PCM sample rate.");
  if (audio.length < Math.floor(sampleRate * 0.08)) throw new RangeError("PCM is too short.");
  let peak = 0;
  let sumSquares = 0;
  let sum = 0;
  for (let i = 0; i < audio.length; i++) {
    const sample = audio[i];
    if (!Number.isFinite(sample)) throw new TypeError("Non-finite PCM sample at index " + i + ".");
    const magnitude = Math.abs(sample);
    if (magnitude > peak) peak = magnitude;
    sum += sample;
    sumSquares += sample * sample;
  }
  return {
    peak,
    rms: Math.sqrt(sumSquares / audio.length),
    dcOffset: sum / audio.length,
    durationSeconds: audio.length / sampleRate
  };
}

export function enhanceSpeechPcm(input, sampleRate) {
  const before = inspectSpeechPcm(input, sampleRate);
  if (before.peak < 0.00001 || before.rms < 0.000001) {
    throw new RangeError("TTS returned silent PCM.");
  }

  const output = new Float32Array(input.length);
  const dc = before.dcOffset;
  let peakAfterDc = 0;
  for (let i = 0; i < input.length; i++) {
    const sample = input[i] - dc;
    output[i] = sample;
    const magnitude = Math.abs(sample);
    if (magnitude > peakAfterDc) peakAfterDc = magnitude;
  }
  if (!Number.isFinite(peakAfterDc) || peakAfterDc < 0.00001) {
    throw new RangeError("Speech signal vanished after DC correction.");
  }

  // Gentle sample-envelope compression: 0.35 threshold, approx 2:1 ratio.
  // Attack/release smoothing limits abrupt gain changes; no denoising is claimed.
  const threshold = 0.35;
  const attack = Math.exp(-1 / (sampleRate * 0.008));
  const release = Math.exp(-1 / (sampleRate * 0.090));
  let envelope = 0;
  for (let i = 0; i < output.length; i++) {
    const magnitude = Math.abs(output[i]);
    const coefficient = magnitude > envelope ? attack : release;
    envelope = coefficient * envelope + (1 - coefficient) * magnitude;
    if (envelope > threshold) {
      const compressed = threshold + (envelope - threshold) * 0.5;
      output[i] *= compressed / envelope;
    }
  }
  let compressedPeak = 0;
  for (let i = 0; i < output.length; i++) compressedPeak = Math.max(compressedPeak, Math.abs(output[i]));
  const targetPeak = 0.92;
  const gain = Math.min(targetPeak / Math.max(compressedPeak, 0.00001), 4.0);
  for (let i = 0; i < output.length; i++) output[i] *= gain;

  // Tiny linear fades avoid clicks at the exact start/end without trimming speech.
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.006), Math.floor(output.length / 2));
  for (let i = 0; i < fadeSamples; i++) {
    const fade = fadeSamples <= 1 ? 0 : i / (fadeSamples - 1);
    output[i] *= fade;
    output[output.length - 1 - i] *= fade;
  }

  const after = inspectSpeechPcm(output, sampleRate);
  if (after.peak > 0.98 || after.rms < 0.000001) {
    throw new RangeError("Conditioned speech PCM failed its level/silence check.");
  }
  return { audio: output, sampleRate, before, after, gain, dcRemoved: dc };
}


/**
 * Encode verified mono Float32 PCM as 16-bit little-endian WAV.
 * This deliberately avoids the package WAV helper and verifies the
 * serialized sample payload, not just the RIFF header.
 */
export function encodeVerifiedPcm16Wav(audio, sampleRate) {
  const quality = inspectSpeechPcm(audio, sampleRate);
  if (quality.peak < 0.00001 || quality.rms < 0.000001) {
    throw new RangeError("Cannot encode silent PCM as WAV.");
  }
  const dataBytes = audio.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const write = (offset, value) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, dataBytes, true);
  let encodedPeak = 0;
  let encodedSquares = 0;
  for (let i = 0; i < audio.length; i++) {
    const sample = Math.max(-1, Math.min(1, audio[i]));
    const pcm = sample < 0 ? Math.round(sample * 32768) : Math.round(sample * 32767);
    view.setInt16(44 + i * 2, pcm, true);
    const magnitude = Math.abs(pcm);
    if (magnitude > encodedPeak) encodedPeak = magnitude;
    encodedSquares += pcm * pcm;
  }
  const encodedRms = Math.sqrt(encodedSquares / audio.length);
  if (encodedPeak < 1 || encodedRms < 1) {
    throw new RangeError("WAV payload is silent after PCM16 encoding.");
  }
  return new Blob([buffer], { type: "audio/wav" });
}
