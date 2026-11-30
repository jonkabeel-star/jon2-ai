import test from "node:test";
import assert from "node:assert/strict";
import { buildVoiceBackendAttempts } from "../voice/backend-policy.js";

test("FP16 is offered only when the browser preflight confirms WebGPU shader-f16", () => {
  const attempts = buildVoiceBackendAttempts({ supportsFp16WebGpu: false });
  assert.equal(attempts.length, 1);
  assert.deepEqual(attempts[0].options, { dtype: "fp32", device: "wasm", worker: true });
});

test("supported FP16 uses explicit WebGPU and then falls back once to FP32/WASM", () => {
  const attempts = buildVoiceBackendAttempts({ supportsFp16WebGpu: true });
  assert.equal(attempts.length, 2);
  assert.deepEqual(attempts[0].options, { dtype: "fp16", device: "webgpu", worker: true });
  assert.deepEqual(attempts[1].options, { dtype: "fp32", device: "wasm", worker: true });
  assert.ok(attempts.every(attempt => attempt.options.worker === true));
});

test("the browser policy never retries WASM on the main thread after worker memory failure", () => {
  const attempts = buildVoiceBackendAttempts({ supportsFp16WebGpu: false });
  assert.equal(attempts.some(attempt => attempt.options.worker === false), false);
});
