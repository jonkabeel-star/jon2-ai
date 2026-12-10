"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { validateVideoBrief, validateScenePlan, transitionJob } = require("./video-pipeline");

test("validates and normalizes an Arabic video brief", () => {
  const brief = validateVideoBrief({
    topic: "الفضاء للأطفال", audience: "أطفال 7-12", style: "وثائقي",
    durationSeconds: 180, language: "ar-EG", aspectRatio: "9:16"
  });
  assert.equal(brief.dialect, "مصري");
  assert.equal(brief.durationSeconds, 180);
});

test("rejects invalid video duration", () => {
  assert.throws(() => validateVideoBrief({
    topic: "الفضاء", audience: "أطفال", style: "وثائقي", durationSeconds: 2
  }), RangeError);
});

test("validates scenes and flags assets needing rights review", () => {
  const plan = validateScenePlan([
    { durationSeconds: 90, narration: "المشهد الأول", visualPrompt: "كوكب الأرض من الفضاء" },
    { durationSeconds: 90, narration: "المشهد الثاني", visualPrompt: "القمر بجوار الأرض", assetRights: "owned" }
  ], 180);
  assert.equal(plan.totalDurationSeconds, 180);
  assert.equal(plan.rightsReviewRequired, true);
});

test("rejects scene plans whose duration materially differs from the brief", () => {
  assert.throws(() => validateScenePlan([
    { durationSeconds: 20, narration: "نص", visualPrompt: "صورة" }
  ], 180), RangeError);
});

test("prevents skipping pipeline stages and requires exact MP4 evidence before approval", () => {
  const job = { stage: "quality_review", mp4Sha256: "a".repeat(64), approvalId: "approval-1" };
  assert.throws(() => transitionJob(job, "queued", { approvalId: "approval-1" }), /انتقال غير مسموح/);
  assert.throws(() => transitionJob(job, "awaiting_approval", { mp4Sha256: "b".repeat(64) }), /بصمة/);
  assert.equal(transitionJob(job, "awaiting_approval", { mp4Sha256: "a".repeat(64) }).stage, "awaiting_approval");
});

test("requires approval for the exact version before queueing", () => {
  const job = { stage: "awaiting_approval", mp4Sha256: "a".repeat(64), approvalId: "approval-1" };
  assert.throws(() => transitionJob(job, "queued", { approvalId: "other" }), /موافقة/);
  assert.equal(transitionJob(job, "queued", { approvalId: "approval-1" }).stage, "queued");
});
