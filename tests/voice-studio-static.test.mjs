import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [html, engine, worker, notices] = await Promise.all([
  readFile(new URL("../index.html", import.meta.url), "utf8"),
  readFile(new URL("../voice-engine.js", import.meta.url), "utf8"),
  readFile(new URL("../service-worker.js", import.meta.url), "utf8"),
  readFile(new URL("../THIRD_PARTY_NOTICES.md", import.meta.url), "utf8"),
]);

test("voice studio exposes text, load, playback, stop and both exports", () => {
  for (const id of [
    "voiceStandaloneText", "jon2TtsLoad", "jon2TtsPlay",
    "jon2TtsStop", "jon2TtsWav", "jon2TtsMp3",
    "jon2TtsAudio", "jon2TtsStatus", "jon2TtsProgress"
  ]) assert.ok(html.includes('id="' + id + '"'), "missing UI element: " + id);
  assert.ok(html.includes('<audio id="jon2TtsAudio" controls playsinline preload="auto"'));
  assert.ok(html.includes('<script type="module" src="./voice-engine.js?v=14"></script>'));
  assert.ok(html.includes('id="jon2TtsPlay" disabled>توليد الصوت</button>'));
});

test("service worker app shell includes the voice engine", () => {
  assert.ok(worker.includes('"./voice-engine.js?v=14"'));
  assert.ok(worker.includes('jon2-iphone-shell-v14'));
  assert.ok(html.includes('updateViaCache: "none"'), "service worker script updates must bypass the browser HTTP cache");
  assert.ok(html.includes("await registration.update()"), "page load must explicitly check for a new service worker");
  assert.ok(html.includes('"controllerchange"'), "page must reload once when the new worker takes control");
});

test("voice engine pins package version and uses in-browser synthesis", () => {
  assert.ok(engine.includes("./voice/vendor/nabra-tts.js"));
  assert.ok(engine.includes("./voice/vendor/ort/"));
  assert.ok(engine.includes("./voice/vendor/lamejs.js"));
  assert.ok(!engine.includes("cdn.jsdelivr.net"), "voice runtime must not load code from a CDN");
  assert.ok(engine.includes("NabraTTS.load"));
  assert.ok(engine.includes('dtype: "fp16"'));
  assert.ok(engine.includes('device: "auto"'));
  assert.ok(engine.includes('dtype: "fp32", device: "wasm", worker: true'), "FP32/WASM fallback must exist");
  assert.ok(engine.includes('dtype: "fp32", device: "wasm", worker: false'), "main-thread fallback must exist");
  assert.ok(engine.includes("errorText(error)"), "load errors must expose useful diagnostics");
  assert.ok(engine.includes("فشل تحميل المحرك. تفاصيل الخطأ من المتصفح:"), "load failure must expose browser diagnostics");
  assert.ok(engine.includes("فشل توليد الصوت. تفاصيل الخطأ:"), "synthesis failure must expose browser diagnostics");
  assert.ok(engine.includes("engine.device"), "successful backend must be reported");
  assert.ok(engine.includes('generateBtn.disabled = value || !textInput.value.trim()'), "generate button must be enabled by non-empty text");
  assert.ok(engine.includes("will be loaded automatically") || engine.includes("سيُحمّل المحرك تلقائيًا"), "generate action must explain lazy engine loading");
  assert.ok(engine.includes("tts.generate(text)"));
  assert.ok(engine.includes("tts.toWav(audio)"));
  assert.ok(engine.includes("المحرك أعاد ملفًا صامتًا"), "silent PCM must be rejected before download");
  assert.ok(engine.includes("audioEl.load()"), "generated WAV must be reloaded before playback");
  assert.ok(engine.includes("unlockPlaybackAudio()"), "iOS audio must be unlocked on the tap before asynchronous generation");
  assert.ok(engine.includes("playPcm(generated.audio, generated.sampleRate, context)"), "generated PCM must have a direct Web Audio playback path");
  assert.ok(engine.includes("if (context.state !== \"running\") await context.resume()"), "resume Web Audio immediately before playback");
  assert.ok(engine.includes("trying the WAV player"), "fall back to HTML audio if Web Audio playback fails");
  assert.ok(engine.includes("audioEl.volume = 1"), "ensure the fallback player is audible");
  assert.ok(engine.includes("encodeMp3(currentAudio, currentSampleRate, lamejs)"));
  assert.ok(engine.includes("text.length > 4000"));
  const mp3Handler = engine.split('mp3Btn?.addEventListener("click", async () => {')[1]?.split('textInput.addEventListener("input"')[0] ?? "";
  assert.ok(mp3Handler.length > 0, "MP3 handler must exist");
  assert.ok(!mp3Handler.includes(".generate("), "MP3 export must reuse generated audio");
  assert.ok(!engine.includes('fetch("/api/'), "voice text must not be sent to a Jon2 API");
});

test("third-party license and data-flow disclosures are present", () => {
  assert.ok(notices.includes("GPL-3.0-or-later"));
  assert.ok(notices.includes("Apache-2.0"));
  assert.ok(notices.includes("LGPL-3.0"));
  assert.ok(notices.includes("lame.sourceforge.net"));
  assert.ok(notices.includes("self-hosted code/runtime assets") && notices.includes("Hugging Face"));
  assert.ok(notices.includes("does not send entered text"));
});
