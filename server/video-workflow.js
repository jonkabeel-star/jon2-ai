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

function createStoryboard(project, scenes) {
  if (!project || project.schemaVersion !== 1 ||
      !ALLOWED_DURATIONS.has(Number(project.durationSeconds))) {
    fail("بيانات مشروع الفيديو غير صالحة لإنشاء مخطط المشاهد.");
  }
  if (!Array.isArray(scenes) || scenes.length < 1 || scenes.length > 60) {
    fail("يجب أن يحتوي مخطط المشاهد على مشهد واحد إلى 60 مشهدًا.");
  }

  const allowedShots = new Set(["wide", "medium", "closeup", "detail"]);
  const allowedMoves = new Set(["static", "pan", "tilt", "dolly", "tracking", "zoom"]);
  const normalized = scenes.map((scene, index) => {
    const durationSeconds = Number(scene && scene.durationSeconds);
    const narration = typeof scene?.narration === "string" ? scene.narration.trim() : "";
    const visualDescription = typeof scene?.visualDescription === "string"
      ? scene.visualDescription.trim()
      : "";
    const shotType = scene?.shotType || "medium";
    const cameraMovement = scene?.cameraMovement || "static";
    const dialogue = Array.isArray(scene?.dialogue) ? scene.dialogue : [];

    if (!Number.isInteger(durationSeconds) || durationSeconds < 3 || durationSeconds > 120) {
      fail(`مدة المشهد رقم ${index + 1} يجب أن تكون بين 3 و120 ثانية.`);
    }
    if (!visualDescription || visualDescription.length > 1200) {
      fail(`وصف الصورة للمشهد رقم ${index + 1} مطلوب وبحد أقصى 1200 حرف.`);
    }
    if (narration.length > 2500 || !allowedShots.has(shotType) || !allowedMoves.has(cameraMovement)) {
      fail(`بيانات المشهد رقم ${index + 1} غير صالحة.`);
    }
    if (dialogue.length > 8 || dialogue.some(line =>
      !line || typeof line.speaker !== "string" || !line.speaker.trim() ||
      line.speaker.length > 60 || typeof line.text !== "string" ||
      !line.text.trim() || line.text.length > 600
    )) {
      fail(`الحوار في المشهد رقم ${index + 1} غير صالح.`);
    }

    return {
      sceneNumber: index + 1,
      durationSeconds,
      narration,
      dialogue: dialogue.map(line => ({
        speaker: line.speaker.trim(),
        text: line.text.trim()
      })),
      visualDescription,
      shotType,
      cameraMovement
    };
  });

  const plannedSeconds = normalized.reduce((total, scene) => total + scene.durationSeconds, 0);
  const targetSeconds = Number(project.durationSeconds);
  if (plannedSeconds < Math.floor(targetSeconds * 0.8) ||
      plannedSeconds > Math.ceil(targetSeconds * 1.2)) {
    fail("إجمالي زمن المشاهد يجب أن يكون بين 80% و120% من مدة الفيديو المستهدفة.");
  }

  return {
    schemaVersion: 1,
    projectId: project.id,
    language: project.language,
    targetDurationSeconds: targetSeconds,
    plannedDurationSeconds: plannedSeconds,
    scenes: normalized,
    createdAt: new Date().toISOString()
  };
}

function buildImagePromptPack(storyboard, visualStyle = "") {
  if (!storyboard || storyboard.schemaVersion !== 1 ||
      !Array.isArray(storyboard.scenes) || !storyboard.scenes.length) {
    fail("مخطط المشاهد غير صالح لتجهيز أوصاف الصور.");
  }
  const style = typeof visualStyle === "string" ? visualStyle.trim().slice(0, 1000) : "";
  return storyboard.scenes.map(scene => ({
    sceneNumber: scene.sceneNumber,
    prompt: [
      "Create one original cinematic video frame.",
      style ? `Visual style: ${style}` : "Use a coherent, family-friendly cinematic visual style.",
      "Maintain continuity of characters, clothing, colors, and locations across all scenes.",
      `Shot: ${scene.shotType}; camera movement: ${scene.cameraMovement}.`,
      `Scene description: ${scene.visualDescription}`,
      "Do not add captions, logos, watermarks, or readable text."
    ].join("\\n"),
    status: "prompt_ready_generation_not_run"
  }));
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
  hasCompleteRights,\n  createStoryboard,\n  buildImagePromptPack,
  createUploadApproval,
  isApprovalValid,
  assertUploadAllowed
};
