"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createVideoProject,
  advanceVideoProject,
  createUploadApproval,
  isApprovalValid,
  assertUploadAllowed,
  REQUIRED_RIGHTS
} = require("./video-workflow");

const input = {
  idea: "قصة تعليمية أصلية عن رحلة قطرة ماء عبر الطبيعة.",
  audience: "العائلة",
  language: "ar-EG",
  durationSeconds: 180,
  genre: "educational"
};
const rights = Object.fromEntries(REQUIRED_RIGHTS.map(key => [key, true]));
const artifact = {
  videoSha256: "a".repeat(64),
  title: "رحلة قطرة الماء",
  description: "قصة تعليمية أصلية للأطفال والعائلة.",
  visibility: "private"
};

test("creates a validated private video project draft", () => {
  const project = createVideoProject(input);
  assert.equal(project.stage, "idea");
  assert.equal(project.language, "ar-EG");
  assert.equal(project.approval, null);
});

test("rejects missing or too-short ideas", () => {
  assert.throws(() => createVideoProject({ ...input, idea: "قصيرة" }));
});

test("rejects unsupported duration and language", () => {
  assert.throws(() => createVideoProject({ ...input, durationSeconds: 999 }));
  assert.throws(() => createVideoProject({ ...input, language: "xx" }));
});

test("does not allow skipping production stages", () => {
  const project = createVideoProject(input);
  assert.throws(() => advanceVideoProject(project, "rendered"));
});

test("blocks rendering until every rights category is confirmed", () => {
  let project = createVideoProject(input);
  project = advanceVideoProject(project, "script_ready");
  project = advanceVideoProject(project, "storyboard_ready");
  project = advanceVideoProject(project, "assets_ready");
  project = advanceVideoProject(project, "voice_ready");
  assert.throws(() => advanceVideoProject(project, "rendered"), /الحقوق/);
});

test("approval requires complete rights and a valid video hash", () => {
  assert.throws(() => createUploadApproval(artifact, {}), /الحقوق/);
  assert.throws(() => createUploadApproval({ ...artifact, videoSha256: "bad" }, rights));
});

test("approval is bound to exact video bytes and YouTube metadata", () => {
  const approval = createUploadApproval(artifact, rights);
  assert.equal(isApprovalValid(approval, artifact), true);
  assert.equal(isApprovalValid(approval, { ...artifact, videoSha256: "b".repeat(64) }), false);
  assert.equal(isApprovalValid(approval, { ...artifact, title: "عنوان مختلف" }), false);
  assert.equal(isApprovalValid(approval, { ...artifact, visibility: "public" }), false);
});

test("upload is denied unless project stage and exact approval both match", () => {
  const approval = createUploadApproval(artifact, rights);
  assert.throws(() => assertUploadAllowed({ stage: "quality_checked", approval }, artifact), {
    code: "UPLOAD_APPROVAL_REQUIRED"
  });
  assert.equal(assertUploadAllowed({ stage: "approved", approval }, artifact), true);
});
