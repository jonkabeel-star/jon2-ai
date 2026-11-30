export function buildVoiceBackendAttempts({ supportsFp16WebGpu = false } = {}) {
  const attempts = [];
  if (supportsFp16WebGpu) {
    attempts.push({
      label: "FP16 عبر WebGPU",
      options: { dtype: "fp16", device: "webgpu", worker: true }
    });
  }
  attempts.push({
    label: "FP32 متوافق عبر WASM",
    options: { dtype: "fp32", device: "wasm", worker: true }
  });
  return attempts;
}
