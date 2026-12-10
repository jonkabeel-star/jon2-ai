"use strict";

const fs = require("fs/promises");
const { createReadStream } = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Readable } = require("stream");

function validateUploadMetadata(input) {
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const description = typeof input.description === "string" ? input.description.trim() : "";
  const tags = Array.isArray(input.tags) ? input.tags.filter(tag => typeof tag === "string").map(tag => tag.trim()).filter(Boolean).slice(0, 30) : [];
  if (!title || title.length > 100 || description.length > 5000) throw new TypeError("عنوان أو وصف YouTube غير صالح.");
  const privacyStatus = input.privacyStatus || "private";
  if (!["private", "unlisted", "public"].includes(privacyStatus)) throw new TypeError("إعداد الخصوصية غير صالح.");
  if (privacyStatus === "public" && input.allowPublic !== true) throw Object.assign(new Error("النشر العام غير مسموح دون سياسة موافقة صريحة."), { status: 403 });
  let publishAt = null;
  if (input.publishAt) {
    const timestamp = Date.parse(input.publishAt);
    if (!Number.isFinite(timestamp) || timestamp <= Date.now() || privacyStatus !== "private") {
      throw new TypeError("موعد الجدولة يجب أن يكون مستقبلًا مع خصوصية private.");
    }
    publishAt = new Date(timestamp).toISOString();
  }
  return {
    snippet: { title, description, tags, categoryId: String(input.categoryId || "22"), defaultLanguage: input.language || "ar" },
    status: { privacyStatus, ...(publishAt ? { publishAt } : {}) }
  };
}

async function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  const stream = createReadStream(filePath);
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest("hex");
}

async function uploadApprovedVideo(options) {
  const filePath = path.resolve(options.videoPath || "");
  const stat = await fs.stat(filePath);
  if (!stat.isFile() || stat.size < 1) throw new Error("ملف MP4 غير موجود أو فارغ.");
  const actualHash = await sha256File(filePath);
  if (!options.approval || options.approval.approved !== true || options.approval.sha256 !== actualHash) {
    throw Object.assign(new Error("تم رفض الرفع: لا توجد موافقة على بصمة ملف MP4 الحالي."), { status: 403 });
  }
  const metadata = validateUploadMetadata(options.metadata || {});
  const mimeType = "video/mp4";
  const initUrl = new URL("https://www.googleapis.com/upload/youtube/v3/videos");
  initUrl.searchParams.set("uploadType", "resumable");
  initUrl.searchParams.set("part", "snippet,status");
  const start = await fetch(initUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${options.accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": mimeType,
      "X-Upload-Content-Length": String(stat.size)
    },
    body: JSON.stringify(metadata),
    signal: AbortSignal.timeout(30000)
  });
  if (!start.ok) throw Object.assign(new Error("تعذر بدء رفع الفيديو إلى YouTube."), { status: 502, code: "YOUTUBE_UPLOAD_INIT_FAILED" });
  const uploadUrl = start.headers.get("location");
  if (!uploadUrl || !uploadUrl.startsWith("https://")) throw new Error("لم يُرجع YouTube رابط رفع آمنًا.");
  let uploadResponse;
  try {
    uploadResponse = await fetch(uploadUrl, {
      method: "PUT",
      headers: { Authorization: `Bearer ${options.accessToken}`, "Content-Type": mimeType, "Content-Length": String(stat.size) },
      body: Readable.toWeb(createReadStream(filePath)),
      duplex: "half",
      signal: AbortSignal.timeout(60 * 60 * 1000)
    });
  } catch {
    throw Object.assign(new Error("انقطع اتصال رفع الفيديو ونتيجته غير مؤكدة. أوقفنا الإعادة التلقائية لمنع التكرار."), { status: 502, code: "YOUTUBE_UPLOAD_UNCERTAIN" });
  }
  const uploaded = await uploadResponse.json().catch(() => ({}));
  if (!uploadResponse.ok || !uploaded.id) throw Object.assign(new Error("نتيجة رفع الفيديو غير مؤكدة؛ أوقفنا إعادة المحاولة التلقائية لتجنب تكرار الفيديو."), { status: 502, code: "YOUTUBE_UPLOAD_UNCERTAIN" });
  if (options.thumbnailPath) {
    const thumbnailPath = path.resolve(options.thumbnailPath);
    const thumbnailStat = await fs.stat(thumbnailPath);
    if (!thumbnailStat.isFile() || thumbnailStat.size > 2 * 1024 * 1024) throw new Error("الصورة المصغرة غير صالحة أو أكبر من 2 ميجابايت.");
    const thumbnail = await fs.readFile(thumbnailPath);
    let thumbnailResponse = null;
    try {
      thumbnailResponse = await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(uploaded.id)}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${options.accessToken}`, "Content-Type": "image/jpeg", "Content-Length": String(thumbnail.length) },
        body: thumbnail,
        signal: AbortSignal.timeout(30000)
      });
    } catch {}
    if (!thumbnailResponse?.ok) {
      return {
        videoId: uploaded.id,
        url: `https://www.youtube.com/watch?v=${encodeURIComponent(uploaded.id)}`,
        privacyStatus: uploaded.status?.privacyStatus || metadata.status.privacyStatus,
        sha256: actualHash,
        scheduledAt: metadata.status.publishAt || null,
        thumbnailWarning: "VIDEO_UPLOADED_THUMBNAIL_FAILED"
      };
    }
  }
  return {
    videoId: uploaded.id,
    url: `https://www.youtube.com/watch?v=${encodeURIComponent(uploaded.id)}`,
    privacyStatus: uploaded.status?.privacyStatus || metadata.status.privacyStatus,
    sha256: actualHash,
    scheduledAt: metadata.status.publishAt || null
  };
}

module.exports = { validateUploadMetadata, sha256File, uploadApprovedVideo };
