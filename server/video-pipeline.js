"use strict";

const LANGUAGES = new Set(["ar-EG", "ar", "en"]);
const ASPECT_RATIOS = new Set(["9:16", "16:9", "1:1"]);
const STAGES = [
  "draft", "researching", "scripting", "storyboarding", "asset_generation",
  "voice_generation", "rendering", "quality_review", "awaiting_approval",
  "queued", "uploading", "published"
];
const TRANSITIONS = new Map(STAGES.slice(0, -1).map((stage, index) => [stage, STAGES[index + 1]]));
TRANSITIONS.set("failed", "draft");
TRANSITIONS.set("cancelled", "draft");

function validateVideoBrief(input) {
  if (!input || typeof input !== "object") throw new TypeError("موجز الفيديو غير صالح.");
  const topic = clean(input.topic, 240);
  const audience = clean(input.audience, 120);
  const style = clean(input.style, 100);
  const durationSeconds = Number(input.durationSeconds);
  const language = LANGUAGES.has(input.language) ? input.language : "ar-EG";
  const aspectRatio = ASPECT_RATIOS.has(input.aspectRatio) ? input.aspectRatio : "9:16";
  if (!topic || !audience || !style) throw new TypeError("الموضوع والجمهور والأسلوب مطلوبة.");
  if (!Number.isInteger(durationSeconds) || durationSeconds < 15 || durationSeconds > 3600) {
    throw new RangeError("مدة الفيديو يجب أن تكون بين 15 ثانية وساعة.");
  }
  return {
    topic, audience, style, durationSeconds, language, aspectRatio,
    dialect: clean(input.dialect, 40) || (language === "ar-EG" ? "مصري" : ""),
    factuality: input.factuality === "documentary" ? "documentary" : "creative"
  };
}

function validateScenePlan(input, expectedDurationSeconds) {
  if (!Array.isArray(input) || input.length === 0 || input.length > 120) {
    throw new TypeError("خطة المشاهد يجب أن تحتوي من مشهد إلى 120 مشهدًا.");
  }
  const scenes = input.map((scene, index) => {
    const durationSeconds = Number(scene?.durationSeconds);
    const narration = clean(scene?.narration, 4000);
    const visualPrompt = clean(scene?.visualPrompt, 1200);
    if (!Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 300 || !narration || !visualPrompt) {
      throw new TypeError(`بيانات المشهد رقم ${index + 1} غير مكتملة.`);
    }
    return {
      id: clean(scene.id, 80) || `scene-${index + 1}`,
      durationSeconds,
      narration,
      visualPrompt,
      onScreenText: clean(scene.onScreenText, 300),
      assetRights: scene.assetRights === "owned" || scene.assetRights === "licensed" ? scene.assetRights : "needs_review"
    };
  });
  const actualDuration = scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0);
  if (Number.isFinite(expectedDurationSeconds) && Math.abs(actualDuration - expectedDurationSeconds) > Math.max(5, expectedDurationSeconds * 0.1)) {
    throw new RangeError("إجمالي مدة المشاهد لا يطابق مدة الفيديو المطلوبة.");
  }
  return { scenes, totalDurationSeconds: actualDuration, rightsReviewRequired: scenes.some(scene => scene.assetRights === "needs_review") };
}

function transitionJob(job, nextStage, evidence = {}) {
  if (!job || typeof job !== "object" || !STAGES.includes(job.stage) && !["failed", "cancelled"].includes(job.stage)) {
    throw new TypeError("حالة المشروع الحالية غير صالحة.");
  }
  if (nextStage === "failed" || nextStage === "cancelled") {
    if (["published", "cancelled"].includes(job.stage)) throw new Error("لا يمكن تغيير حالة مشروع منشور أو ملغى.");
    return { ...job, stage: nextStage, updatedAt: new Date().toISOString() };
  }
  const expected = TRANSITIONS.get(job.stage);
  if (nextStage !== expected) throw new Error(`انتقال غير مسموح: ${job.stage} → ${nextStage}.`);
  if (nextStage === "awaiting_approval" && evidence.mp4Sha256 !== job.mp4Sha256) {
    throw new Error("يجب ربط المراجعة ببصمة ملف MP4 النهائي.");
  }
  if (nextStage === "queued" && evidence.approvalId !== job.approvalId) {
    throw new Error("لا يمكن وضع الفيديو في قائمة النشر دون موافقة النسخة الحالية.");
  }
  return { ...job, stage: nextStage, updatedAt: new Date().toISOString() };
}

function clean(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

module.exports = { validateVideoBrief, validateScenePlan, transitionJob, STAGES };
