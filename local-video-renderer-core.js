export const MAX_SCENES = 60;
export const MIN_SCENE_SECONDS = 2;
export const MAX_SCENE_SECONDS = 30;

export function createRenderPlan({ sceneCount, secondsPerScene, width, height, title }) {
  if (!Number.isInteger(sceneCount) || sceneCount < 1 || sceneCount > MAX_SCENES) {
    throw new Error("أضف من مشهد واحد إلى 60 مشهدًا.");
  }
  if (!Number.isInteger(secondsPerScene) ||
      secondsPerScene < MIN_SCENE_SECONDS || secondsPerScene > MAX_SCENE_SECONDS) {
    throw new Error("مدة كل مشهد يجب أن تكون بين ثانيتين و30 ثانية.");
  }
  if (![[1280, 720], [1920, 1080]].some(([w, h]) => w === width && h === height)) {
    throw new Error("مقاس الفيديو غير مدعوم.");
  }
  const safeTitle = typeof title === "string" ? title.trim().slice(0, 100) : "";
  return Object.freeze({
    title: safeTitle || "فيديو من Jon2",
    sceneCount,
    secondsPerScene,
    width,
    height,
    durationSeconds: sceneCount * secondsPerScene,
    output: "browser_recording",
    networkUpload: false
  });
}

export function fitImage(sourceWidth, sourceHeight, targetWidth, targetHeight) {
  if (![sourceWidth, sourceHeight, targetWidth, targetHeight].every(Number.isFinite) ||
      sourceWidth <= 0 || sourceHeight <= 0 || targetWidth <= 0 || targetHeight <= 0) {
    throw new Error("أبعاد الصورة أو الفيديو غير صالحة.");
  }
  const scale = Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  return Object.freeze({
    sx: (width - targetWidth) / 2 / scale,
    sy: (height - targetHeight) / 2 / scale,
    sw: targetWidth / scale,
    sh: targetHeight / scale
  });
}

export function chooseRecordingMimeType(isSupported) {
  for (const type of [
    "video/mp4;codecs=h264,aac",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm"
  ]) {
    if (isSupported(type)) return type;
  }
  throw new Error("هذا المتصفح لا يدعم تسجيل الفيديو بصيغة متاحة. جرّب Safari محدثًا أو متصفحًا يدعم MediaRecorder.");
}
