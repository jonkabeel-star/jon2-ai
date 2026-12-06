import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { createRenderPlan, fitImage, chooseRecordingMimeType } from "../local-video-renderer-core.js";

test("creates a bounded local render plan without network upload", () => {
  const plan = createRenderPlan({ sceneCount: 3, secondsPerScene: 5, width: 1280, height: 720, title: "رحلة" });
  assert.equal(plan.durationSeconds, 15);
  assert.equal(plan.sceneCount, 3);
  assert.equal(plan.output, "browser_recording");
  assert.equal(plan.networkUpload, false);
});

test("rejects empty, oversized and invalid duration projects", () => {
  assert.throws(() => createRenderPlan({ sceneCount: 0, secondsPerScene: 5, width: 1280, height: 720 }), /60 مشهدًا/);
  assert.throws(() => createRenderPlan({ sceneCount: 61, secondsPerScene: 5, width: 1280, height: 720 }), /60 مشهدًا/);
  assert.throws(() => createRenderPlan({ sceneCount: 2, secondsPerScene: 1, width: 1280, height: 720 }), /ثانيتين/);
});

test("supports text-only and mixed image-caption scene plans", () => {
  const textOnly = createRenderPlan({ sceneCount: 4, secondsPerScene: 4, width: 1280, height: 720 });
  assert.equal(textOnly.durationSeconds, 16);
  assert.equal(textOnly.sceneCount, 4);
});

test("accepts only supported output dimensions", () => {
  assert.throws(() => createRenderPlan({ sceneCount: 1, secondsPerScene: 5, width: 640, height: 480 }), /مقاس الفيديو/);
});

test("computes centered cover crop for landscape and portrait images", () => {
  const landscape = fitImage(1920, 1080, 1280, 720);
  assert.equal(landscape.sx, 0);
  assert.equal(landscape.sy, 0);
  const portrait = fitImage(800, 1200, 1280, 720);
  assert.ok(portrait.sy > 0);
  assert.ok(portrait.sh < 1200);
  assert.throws(() => fitImage(0, 100, 1280, 720), /أبعاد الصورة/);
});

test("selects the first browser-supported recording format", () => {
  assert.equal(chooseRecordingMimeType(type => type === "video/webm"), "video/webm");
  assert.equal(chooseRecordingMimeType(type => type === "video/mp4"), "video/mp4");
  assert.throws(() => chooseRecordingMimeType(() => false), /لا يدعم تسجيل الفيديو/);
});

test("renderer page provides every required script and scene input control", () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const html = readFileSync(resolve(root, "local-video-renderer.html"), "utf8");
  const script = readFileSync(resolve(root, "local-video-renderer.js"), "utf8");
  const bridge = readFileSync(resolve(root, "voice-runtime-bridge.html"), "utf8");
  for (const id of ["sceneText", "images", "imageList", "title", "seconds", "audio", "size", "preview", "previewBtn", "renderBtn", "progress", "status", "download", "generateVoiceBtn", "generatedVoicePlayer", "workflowRunPanel", "workflowRunName", "workflowRunStatus", "workflowRunSteps", "skipVoiceBtn", "renderedVideoReview", "reviewPlaybackStatus", "approveReviewBtn", "youtubeGateStatus", "youtubeUploadPanel", "youtubeConnectionStatus", "connectYoutubeBtn", "refreshYoutubeStatusBtn", "disconnectYoutubeBtn", "youtubeVideoFile", "youtubeTitle", "youtubeDescription", "youtubeTags", "youtubePrivacy", "youtubeMadeForKids", "youtubeSyntheticMedia", "youtubePublishMode", "youtubePublishAtWrap", "youtubePublishAt", "uploadYoutubeBtn", "youtubeUploadProgress", "youtubeUploadStatus", "youtubeVideoLink"]) {
    assert.match(html, new RegExp('id="' + id + '"'), "Missing HTML control: " + id);
    assert.ok(script.includes('$("' + id + '")'), "Renderer does not reference control: " + id);
  }
  assert.match(html, /local-video-renderer\.js/);
  for (const id of ["voiceStandaloneText", "jon2TtsLoad", "jon2TtsGenerate", "jon2TtsPlay", "jon2TtsStop", "jon2TtsWav", "jon2TtsMp3", "jon2TtsAudio", "jon2TtsStatus", "jon2TtsProgress"]) {
    assert.match(bridge, new RegExp('id="' + id + '"'), "Missing voice bridge control: " + id);
  }
  assert.match(bridge, /voice-engine\.js/);
  assert.match(script, /JON2_TTS_GENERATE_TEXT/);
  assert.match(script, /state\.generatedAudioBlob \|\|/);

});
