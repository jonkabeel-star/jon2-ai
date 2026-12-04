"use strict";

const crypto = require("node:crypto");

const VIDEO_STAGES = Object.freeze([
  "idea",
  "script_ready",
  "storyboard_ready",
  "assets_ready",
  "voice_ready",
  "rendered",
  "quality_checked",
  "approved",
  "upload_queued",
  "uploaded"
]);

const REQUIRED_RIGHTS = Object.freeze([
  "script",
  "visuals",
  "audio",
  "voice",
  "third_party_material"
]);

const ALLOWED_LANGUAGES = new Set(["ar-EG", "ar", "en"]);
const ALLOWED_DURATIONS = new Set([60, 180, 300, 600]);
const ALLOWED_VISIBILITY = new Set(["private", "unlisted", "public"]);

function fail(message, code = "INVALID_VIDEO_WORKFLOW") {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function createVideoProject(input = {}) {
  const idea = typeof input.idea === "string" ? input.idea.trim() : "";
  const audience = typeof input.audience === "string" ? input.audience.trim() : "";
  const language = input.language;
  const durationSeconds = Number(input.durationSeconds);

  if (idea.length < 20 || idea.length > 3000) fail("الفكرة يجب أن تكون بين 20 و3000 حرف.");
  if (!audience || audience.length > 120) fail("حدد الجمهور المستهدف.");
  if (!ALLOWED_LANGUAGES.has(language)) fail("لغة الفيديو غير مدعومة.");
  if (!ALLOWED_DURATIONS.has(durationSeconds)) fail("مدة الفيديو غير مدعومة.");

  return {
    schemaVersion: 1,
    id: crypto.randomUUID(),
    title: typeof input.title === "string" ? input.title.trim().slice(0, 100) : "",
    idea,
    audience,
    language,
    durationSeconds,
    genre: typeof input.genre === "string" ? input.genre.trim().slice(0, 80) : "general",
    stage: "idea",
    rights: Object.fromEntries(REQUIRED_RIGHTS.map(key => [key, false])),
    approval: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

function advanceVideoProject(project, nextStage) {
  if (!project || project.schemaVersion !== 1 || !VIDEO_STAGES.includes(project.stage)) {
    fail("حالة مشروع الفيديو غير صالحة.");
  }
  const currentIndex = VIDEO_STAGES.indexOf(project.stage);
  if (VIDEO_STAGES[currentIndex + 1] !== nextStage) {
    fail("لا يمكن تخطي مرحلة من مراحل إنتاج الفيديو.");
  }
  if (nextStage === "rendered" && !hasCompleteRights(project.rights)) {
    fail("لا يمكن تركيب الفيديو قبل اكتمال إثبات الحقوق.");
  }
  if (nextStage === "approved" && !project.approval) {
    fail("لا يمكن اعتماد الفيديو دون موافقة مرتبطة بالنسخة النهائية.");
  }
  return { ...project, stage: nextStage, updatedAt: new Date().toISOString() };
}

function hasCompleteRights(rights) {
  return Boolean(rights && REQUIRED_RIGHTS.every(key => rights[key] === true));
}

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function normalizeArtifact(artifact = {}) {
  const videoSha256 = typeof artifact.videoSha256 === "string" ? artifact.videoSha256.toLowerCase() : "";
  if (!/^[a-f0-9]{64}$/.test(videoSha256)) fail("بصمة ملف الفيديو غير صالحة.");
  const title = typeof artifact.title === "string" ? artifact.title.trim() : "";
  const description = typeof artifact.description === "string" ? artifact.description.trim() : "";
  const visibility = artifact.visibility;
  if (!title || title.length > 100) fail("عنوان YouTube مطلوب وبحد أقصى 100 حرف.");
  if (description.length > 5000) fail("وصف YouTube يتجاوز الحد المسموح.");
  if (!ALLOWED_VISIBILITY.has(visibility)) fail("إعداد الخصوصية غير صالح.");
  return { videoSha256, title, description, visibility };
}

function createUploadApproval(artifact, rights) {
  if (!hasCompleteRights(rights)) fail("الموافقة مرفوضة: لم تكتمل مراجعة الحقوق.");
  const normalized = normalizeArtifact(artifact);
  const metadataSha256 = sha256(JSON.stringify({
    title: normalized.title,
    description: normalized.description,
    visibility: normalized.visibility
  }));
  return {
    status: "approved",
    videoSha256: normalized.videoSha256,
    metadataSha256,
    visibility: normalized.visibility,
    approvedAt: new Date().toISOString()
  };
}

function isApprovalValid(approval, artifact) {
  if (!approval || approval.status !== "approved") return false;
  let normalized;
  try {
    normalized = normalizeArtifact(artifact);
  } catch {
    return false;
  }
  const metadataSha256 = sha256(JSON.stringify({
    title: normalized.title,
    description: normalized.description,
    visibility: normalized.visibility
  }));
  return approval.videoSha256 === normalized.videoSha256 &&
    approval.metadataSha256 === metadataSha256 &&
    approval.visibility === normalized.visibility;
}

function assertUploadAllowed(project, artifact) {
  if (!project || project.stage !== "approved" || !isApprovalValid(project.approval, artifact)) {
    fail("الرفع موقوف: يلزم اعتماد صريح مطابق لملف الفيديو وبيانات النشر الحالية.", "UPLOAD_APPROVAL_REQUIRED");
  }
  return true;
}

module.exports = {
  VIDEO_STAGES,
  REQUIRED_RIGHTS,
  createVideoProject,
  advanceVideoProject,
  hasCompleteRights,
  createUploadApproval,
  isApprovalValid,
  assertUploadAllowed
};
