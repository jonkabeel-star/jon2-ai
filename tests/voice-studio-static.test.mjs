import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [html, engine, worker, notices, guard] = await Promise.all([
  readFile(new URL("../index.html", import.meta.url), "utf8"),
  readFile(new URL("../voice-engine.js", import.meta.url), "utf8"),
  readFile(new URL("../service-worker.js", import.meta.url), "utf8"),
  readFile(new URL("../THIRD_PARTY_NOTICES.md", import.meta.url), "utf8"),
  readFile(new URL("../voice-ui-guard.js", import.meta.url), "utf8"),
]);

test("voice studio exposes text, load, playback, stop and both exports", () => {
  for (const id of [
    "voiceStandaloneText", "jon2TtsLoad", "jon2TtsGenerate", "jon2TtsPlay",
    "jon2TtsStop", "jon2TtsWav", "jon2TtsMp3",
    "jon2TtsAudio", "jon2TtsStatus", "jon2TtsProgress"
  ]) assert.ok(html.includes('id="' + id + '"'), "missing UI element: " + id);
  assert.ok(html.includes('<audio id="jon2TtsAudio" controls playsinline preload="auto"'));
  assert.ok(html.includes("voice-one-button") && html.includes("توليد الصوت وتشغيله"), "voice UI must expose one primary generate-and-play action");
  assert.ok(html.includes("voice-hidden-control"), "secondary legacy controls must be hidden without removing engine hooks");
  assert.ok(html.includes('<script type="module" id="jon2VoiceEngineModule" src="./voice-engine.js?v=24"></script>'));
  assert.ok(html.includes('<script src="./voice-ui-guard.js?v=1"></script>'));
  assert.ok(engine.includes('generateBtn.disabled = value || !textInput.value.trim()') && engine.includes('generateBtn.disabled = !textInput.value.trim() || busy'), "single generate action must activate when text is entered and disable while busy");
});

test("service worker app shell includes the voice engine", () => {
  assert.ok(worker.includes('"./voice-engine.js?v=24"'));
  assert.ok(worker.includes('"./voice-ui-guard.js?v=1"'));
  assert.ok(worker.includes('"./voice/audio-quality.js"'), "offline app shell must cache the PCM quality module");
  assert.ok(worker.includes('"./voice/text-normalization.js"'), "offline app shell must cache Arabic text normalization");
  assert.ok(worker.includes('"./voice/vendor/rawi_v2.int8.onnx"') && worker.includes('"./voice/vendor/rawi_v2.vocab.json"'), "offline app shell must cache the local Arabic diacritizer and vocabulary");
  assert.ok(worker.includes('"./voice/vendor/RAWI-APACHE-2.0.txt"'), "offline app shell must cache the model license notice");
  assert.ok(worker.includes('jon2-iphone-shell-v25'));
  assert.ok(html.includes("voice-workspace") && html.includes("voice-output-title"), "voice studio must render the refreshed workspace layout");
  assert.ok(!html.includes("النسخة الأولى تدعم العربية الفصحى بصوت واحد"), "remove the verbose capability disclaimer from the voice UI");
  assert.ok(html.includes('updateViaCache: "none"'), "service worker script updates must bypass the browser HTTP cache");
  assert.ok(html.includes("await registration.update()"), "page load must explicitly check for a new service worker");
  assert.ok(html.includes('"controllerchange"'), "page must reload once when the new worker takes control");
});

test("voice engine pins package version and uses in-browser synthesis", () => {
  assert.ok(engine.includes("./voice/vendor/nabra-tts.js"));
  assert.ok(engine.includes("./voice/audio-quality.js"), "speech PCM quality conditioning must run locally before WAV encoding");
  assert.ok(engine.includes("./voice/text-normalization.js") && engine.includes("normalizeSpeechText(text)"), "Arabic text must be normalized before synthesis");
  assert.ok(engine.includes("tts.stream(speechText, { speed: SPEECH_SPEED })"), "Nabra must receive the normalized text");
  assert.ok(engine.includes("enhanceSpeechPcm(audio, sampleRate)"), "generated PCM must be conditioned before export");
  assert.ok(engine.includes("let tts = await loadEngine()"), "backend fallback must reassign the active TTS instance safely");
  assert.ok(engine.includes("./voice/vendor/ort/"));
  assert.ok(engine.includes("./voice/vendor/lamejs.js"));
  assert.ok(!engine.includes("cdn.jsdelivr.net"), "voice runtime must not load code from a CDN");
  assert.ok(engine.includes("NabraTTS.load"));
  assert.ok(engine.includes("diacritizerModelUrl") && engine.includes("diacritizerVocabUrl"), "Nabra must receive self-hosted Rawi-v2 assets");
  assert.ok(engine.includes("diacritizerModelUrl"), "the UI must report whether Arabic automatic tashkeel loaded");
  assert.ok(engine.includes('dtype: "fp16"'));
  assert.ok(engine.includes('device: "auto"'));
  assert.ok(engine.includes('dtype: "fp32", device: "wasm", worker: true'), "FP32/WASM fallback must exist");
  assert.ok(!engine.includes('dtype: "fp32", device: "wasm", worker: false'), "must not retry WASM on the memory-constrained main thread");
  assert.ok(engine.includes("cache: false"), "avoid an extra Cache Storage copy of model bytes during memory-constrained initialization");
  assert.ok(engine.includes("تعذر تجهيز الصوت على هذا الجهاز"), "OOM must stop retries instead of increasing browser memory pressure");
  assert.ok(engine.includes("errorText(error)"), "load errors must expose useful diagnostics");
  assert.ok(engine.includes("function formatDiagnostic(error, phase)"), "load and synthesis failures must expose actionable local diagnostics");
  assert.ok(engine.includes('say(formatDiagnostic(error, "تحميل المحرك"))'), "engine load failures must expose the actual error category and message");
  assert.ok(engine.includes('say(formatDiagnostic(error, "توليد الصوت"))'), "synthesis failures must expose the actual error category and message");
  assert.ok(engine.includes("[رابط ملف محجوب]") && engine.includes("[مسار ملف محجوب]"), "diagnostics must redact remote URLs and local paths");
  assert.ok(engine.includes("لم يُرسل النص إلى أي خدمة صوتية"), "diagnostics must preserve the local-only data-flow disclosure");
  assert.ok(engine.includes("tts.device"), "active backend must remain available for internal fallback diagnostics");
  assert.ok(engine.includes('generateBtn.disabled = value || !textInput.value.trim()'), "generate button must be enabled by non-empty text");
  assert.ok(engine.includes("window.__jon2VoiceBusy = value"), "voice module must share its busy state with the independent UI guard");
  assert.ok(engine.includes("window.__jon2VoiceEngineReady = true"), "voice module must announce successful initialization");
  assert.ok(guard.includes('textInput.addEventListener("input", syncButton)'), "independent guard must enable generation on input even if the module fails");
  assert.ok(guard.includes("stopImmediatePropagation"), "guard must prevent a dead generate click from being silently ignored");
  assert.ok(engine.includes("will be loaded automatically") || engine.includes("سيُحمّل المحرك تلقائيًا"), "generate action must explain lazy engine loading");
  assert.ok(engine.includes("tts.stream(speechText, { speed: SPEECH_SPEED })"), "synthesis must use Nabra streaming and an explicit slower speaking rate");
  assert.ok(engine.includes("const SPEECH_SPEED = 0.88"), "speaking rate must be slower than the default rate");
  assert.ok(engine.includes("جارٍ تحويل النص إلى صوت..."), "synthesis must report chunk-level progress instead of appearing frozen");
  assert.ok(engine.includes("Jon2 voice timing (local only)") && engine.includes("elapsed"), "synthesis must report measured conversion time");
  assert.ok(engine.includes("encodeVerifiedPcm16Wav(cleanAudio, sampleRate)"), "WAV must be encoded from verified PCM locally");
  assert.ok(engine.includes("المحرك أعاد ملفًا صامتًا"), "silent PCM must be rejected before download");
  assert.ok(engine.includes("engineAttemptIndex"), "active backend attempt must be tracked for safe synthesis fallback");
  assert.ok(engine.includes("tts.dispose?.()"), "invalid backend must be disposed before fallback");
  assert.ok(engine.includes("loadEngine(engineAttemptIndex + 1)"), "non-finite PCM must retry using the next FP32/WASM backend");
  assert.ok(engine.includes("بعد تجربة أوضاع التشغيل المتوافقة"), "invalid PCM must remain a hard failure if all backends fail");
  assert.ok(engine.includes("audioEl.load()"), "generated WAV must be reloaded before playback");
  assert.ok(engine.includes('generateBtn.addEventListener("click"'), "single primary action must trigger synthesis");
  assert.ok(engine.includes("const autoPlayback = audioEl.play()"), "generated speech should attempt automatic playback");
  assert.ok(engine.includes('playBtn.addEventListener("click"'), "legacy playback fallback handler must remain available");
  assert.ok(engine.includes("const nativePlayback = audioEl.play()"), "iPhone Safari must start native WAV playback directly inside the play tap");
  assert.ok(engine.includes("const audioContextUnlock = unlockPlaybackAudio()"), "Web Audio fallback must also be unlocked from the play tap");
  assert.ok(engine.includes("if (context.state !== \"running\") await context.resume()"), "resume Web Audio immediately before playback");
  assert.ok(engine.includes("trying Web Audio"), "fall back to Web Audio if native WAV playback fails");
  assert.ok(engine.includes("audioEl.volume = 1"), "ensure native playback is not muted");
  assert.ok(html.includes('id="jon2TtsPlay" disabled>تشغيل الصوت</button>'), "legacy playback fallback hook must remain in the DOM");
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
  assert.ok(notices.includes("Rawi-v2") && notices.includes("TigreGotico") && notices.includes("RAWI-APACHE-2.0.txt"), "Rawi model attribution and license must be documented");
  assert.ok(notices.includes("LGPL-3.0"));
  assert.ok(notices.includes("lame.sourceforge.net"));
  assert.ok(notices.includes("self-hosted code/runtime assets") && notices.includes("Hugging Face"));
  assert.ok(notices.includes("does not send entered text"));
});
