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
  ]) assert.match(html, new RegExp('id="' + id + '"'));
  assert.match(html, /<audio[^>]+controls/);
  assert.match(html, /type="module" src="\\.\\/voice-engine\\.js"/);
});

test("service worker app shell includes the voice engine", () => {
  assert.match(worker, /\\.\\/voice-engine\\.js/);
  assert.match(worker, /jon2-iphone-shell-v10/);
});

test("voice engine pins package version and uses in-browser synthesis", () => {
  assert.match(engine, /nabra-tts@0\\.1\\.0/);
  assert.match(engine, /NabraTTS\\.load/);
  assert.match(engine, /dtype:\\s*"fp16"/);
  assert.match(engine, /device:\\s*"auto"/);
  assert.match(engine, /tts\\.generate\\(text\\)/);
  assert.match(engine, /tts\\.toWav\\(result\\.audio\\)/);
  assert.match(engine, /encodeMp3\\(currentAudio, currentSampleRate, lamejs\\)/);
  assert.match(engine, /text\\.length > 4000/);
  const mp3Handler = engine.split('mp3Btn?.addEventListener("click", async () => {')[1]?.split('textInput.addEventListener("input"')[0] ?? "";
  assert.ok(mp3Handler.length > 0, "MP3 handler must exist");
  assert.doesNotMatch(mp3Handler, /\\.generate\\(/, "MP3 export must reuse generated audio");
  assert.doesNotMatch(engine, /fetch\\s*\\(\\s*["'`]\\/api\\//);
});

test("third-party license and data-flow disclosures are present", () => {
  assert.match(notices, /GPL-3\\.0-or-later/);
  assert.match(notices, /Apache-2\\.0/);
  assert.match(notices, /LGPL-3\\.0/);
  assert.match(notices, /lame\\.sourceforge\\.net/);
  assert.match(notices, /jsDelivr and Hugging Face/);
  assert.match(notices, /does not send entered text/);
});
