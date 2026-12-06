export const MAX_IMAGES = 60;
export const MIN_SCENE_SECONDS = 2;
export const MAX_SCENE_SECONDS = 30;

export function createRenderPlan({ imageCount, secondsPerImage, width, height, title }) {
  if (!Number.isInteger(imageCount) || imageCount < 1 || imageCount > MAX_IMAGES) {
    throw new Error("اختر من صورة واحدة إلى 60 صورة.");
  }
  if (!Number.isInteger(secondsPerImage) ||
      secondsPerImage < MIN_SCENE_SECONDS || secondsPerImage > MAX_SCENE_SECONDS) {
    throw new Error("مدة كل صورة يجب أن تكون بين ثانيتين و30 ثانية.");
  }
  if (![[1280,720],[1920,1080]].some(([w,h]) => w === width && h === height)) {
    throw new Error("مقاس الفيديو غير مدعوم.");
  }
  const safeTitle = typeof title === "string" ? title.trim().slice(0,100) : "";
  return Object.freeze({
    title: safeTitle || "فيديو من Jon2",
    imageCount,
    secondsPerImage,
    width,
    height,
    durationSeconds: imageCount * secondsPerImage,
    output: "browser_recording",
    networkUpload: false
  });
}

export function fitImage(sourceWidth, sourceHeight, targetWidth, targetHeight) {
  if (![sourceWidth,sourceHeight,targetWidth,targetHeight].every(Number.isFinite) ||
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
  for (const type of ["video/mp4;codecs=h264,aac", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]) {
    if (isSupported(type)) return type;
  }
  throw new Error("هذا المتصفح لا يدعم تسجيل الفيديو بصيغة متاحة. جرّب Safari محدثًا أو متصفحًا يدعم MediaRecorder.");
}