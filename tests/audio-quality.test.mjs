import test from "node:test";
import assert from "node:assert/strict";
import { enhanceSpeechPcm, inspectSpeechPcm, encodeVerifiedPcm16Wav } from "../voice/audio-quality.js";

test("speech conditioning removes DC bias and safely raises quiet PCM", () => {
  const rate = 24000;
  const input = new Float32Array(rate);
  for (let i = 0; i < input.length; i++) {
    input[i] = 0.18 * Math.sin(2 * Math.PI * 220 * i / rate) + 0.025;
  }
  const result = enhanceSpeechPcm(input, rate);
  assert.ok(Math.abs(result.after.dcOffset) < 0.0001);
  assert.ok(result.after.peak > result.before.peak);
  assert.ok(result.after.peak <= 0.921);
  assert.ok(result.gain <= 4);
  assert.equal(result.audio.length, input.length);
  assert.equal(result.sampleRate, rate);
  assert.ok(Math.abs(result.audio[0]) < 1e-12);
  assert.ok(Math.abs(result.audio.at(-1)) < 1e-12);
});

test("speech conditioning rejects non-finite, silent and invalid-rate PCM", () => {
  const valid = new Float32Array(24000).fill(0.1);
  const invalid = new Float32Array(valid);
  invalid[123] = Number.NaN;
  assert.throws(() => inspectSpeechPcm(invalid, 24000), /index 123/);
  assert.throws(() => enhanceSpeechPcm(new Float32Array(24000), 24000), /silent/);
  assert.throws(() => enhanceSpeechPcm(valid, 1000), /sample rate/);
});

test("speech conditioning preserves a non-clipped waveform and bounded peak", () => {
  const rate = 24000;
  const input = new Float32Array(rate);
  for (let i = 0; i < input.length; i++) input[i] = 0.98 * Math.sin(2 * Math.PI * 180 * i / rate);
  const result = enhanceSpeechPcm(input, rate);
  assert.ok(result.after.peak <= 0.921);
  assert.ok(result.after.rms > 0.1);
  assert.ok(result.gain < 1);
});


test("verified WAV encoder writes non-zero PCM payload and rejects silence", async () => {
  const rate = 24000;
  const audio = new Float32Array(rate);
  for (let i = 0; i < audio.length; i++) audio[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / rate);
  const wav = encodeVerifiedPcm16Wav(audio, rate);
  const bytes = new Uint8Array(await wav.arrayBuffer());
  assert.equal(String.fromCharCode(...bytes.slice(0, 4)), "RIFF");
  assert.equal(String.fromCharCode(...bytes.slice(8, 12)), "WAVE");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let peak = 0;
  for (let offset = 44; offset < bytes.length; offset += 2) peak = Math.max(peak, Math.abs(view.getInt16(offset, true)));
  assert.ok(peak > 10000, "serialized WAV payload must contain audible-level PCM");
  assert.throws(() => encodeVerifiedPcm16Wav(new Float32Array(rate), rate), /silent/);
});
