import { json, requireOwner, requireVideoDb, readJson, OWNER_ID } from "../video/_shared.js";

export { json, requireOwner, requireVideoDb, readJson, OWNER_ID };

export async function requireOwnerBinaryWrite(request, env) {
  const denied = await requireOwner(request, env);
  if (denied) return denied;
  const origin = request.headers.get("Origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return json(403, { error: "مصدر رفع الفيديو غير مسموح." });
  }
  return null;
}

const encoder = new TextEncoder();
export const YOUTUBE_UPLOAD_SCOPE = "https://www.googleapis.com/auth/youtube.upload";
const MAX_VIDEO_BYTES = 256 * 1024 * 1024 * 1024;

export function hasYoutubeConfig(env) {
  return typeof env.JON2_YOUTUBE_CLIENT_ID === "string" && env.JON2_YOUTUBE_CLIENT_ID.length > 10 &&
    typeof env.JON2_YOUTUBE_CLIENT_SECRET === "string" && env.JON2_YOUTUBE_CLIENT_SECRET.length > 10 &&
    typeof env.JON2_SESSION_SECRET === "string" && env.JON2_SESSION_SECRET.length >= 32;
}

export function callbackUri(request) {
  return new URL("/api/youtube/callback", request.url).toString();
}

export function randomBase64Url(size = 32) {
  const bytes = crypto.getRandomValues(new Uint8Array(size));
  return base64Url(bytes);
}

export function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

export function fromBase64Url(value) {
  const normalized = String(value).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(normalized + "=".repeat((4 - normalized.length % 4) % 4)), char => char.charCodeAt(0));
}

export async function sha256Base64Url(value) {
  return base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}

async function tokenEncryptionKey(secret) {
  const master = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: encoder.encode("jon2-youtube-token-v1"), info: encoder.encode("refresh-token-encryption") },
    master,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptStoredSecret(value, secret) {
  if (typeof value !== "string" || value.length < 1 || value.length > 8192) {
    throw new Error("رمز OAuth المخزن غير صالح.");
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await tokenEncryptionKey(secret);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(value));
  return { iv: base64Url(iv), ciphertext: base64Url(new Uint8Array(ciphertext)) };
}

export async function decryptStoredSecret(record, secret, ivField, ciphertextField) {
  if (!record || typeof record[ivField] !== "string" || typeof record[ciphertextField] !== "string") {
    throw new Error("بيانات الجلسة المشفرة غير صالحة.");
  }
  const key = await tokenEncryptionKey(secret);
  const clear = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64Url(record[ivField]) },
    key,
    fromBase64Url(record[ciphertextField])
  );
  return new TextDecoder().decode(clear);
}

export async function encryptRefreshToken(token, secret) {
  return encryptStoredSecret(token, secret);
}

export async function decryptRefreshToken(record, secret) {
  return decryptStoredSecret(record, secret, "refresh_token_iv", "refresh_token_ciphertext");
}

export function normalizeUploadMetadata(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw Object.assign(new Error("بيانات الفيديو غير صالحة."), { status: 400 });
  }
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const description = typeof input.description === "string" ? input.description.trim() : "";
  const mimeType = typeof input.mimeType === "string" ? input.mimeType.trim().toLowerCase() : "";
  const fileSize = Number(input.fileSize);
  const privacyStatus = input.privacyStatus || "private";
  const tags = input.tags === undefined ? [] : input.tags;
  if (!title || title.length > 100) throw Object.assign(new Error("عنوان الفيديو مطلوب وبحد أقصى 100 حرف."), { status: 400 });
  if (description.length > 5000) throw Object.assign(new Error("وصف الفيديو يتجاوز 5000 حرف."), { status: 400 });
  if (!mimeType.startsWith("video/") && mimeType !== "application/octet-stream") {
    throw Object.assign(new Error("نوع الملف يجب أن يكون فيديو."), { status: 400 });
  }
  if (!Number.isSafeInteger(fileSize) || fileSize < 1 || fileSize > MAX_VIDEO_BYTES) {
    throw Object.assign(new Error("حجم ملف الفيديو غير صالح أو يتجاوز الحد المسموح."), { status: 400 });
  }
  const runId = typeof input.runId === "string" ? input.runId : "";
  const reviewApprovedAt = typeof input.reviewApprovedAt === "string" ? input.reviewApprovedAt : "";
  if (input.reviewApproved !== true || !/^[A-Za-z0-9_-]{8,100}$/.test(runId) ||
      !Number.isFinite(Date.parse(reviewApprovedAt)) || Date.parse(reviewApprovedAt) > Date.now() + 5 * 60 * 1000) {
    throw Object.assign(new Error("يجب إرفاق سجل مراجعة بشرية معتمد قبل إنشاء جلسة الرفع."), { status: 403 });
  }
  if (!["private", "unlisted", "public"].includes(privacyStatus)) {
    throw Object.assign(new Error("إعداد الخصوصية غير مدعوم."), { status: 400 });
  }
  if (!Array.isArray(tags) || tags.length > 20 || tags.some(tag => typeof tag !== "string" || !tag.trim() || tag.length > 30)) {
    throw Object.assign(new Error("الوسوم غير صالحة؛ الحد الأقصى 20 وسمًا."), { status: 400 });
  }
  if (typeof input.selfDeclaredMadeForKids !== "boolean" || typeof input.containsSyntheticMedia !== "boolean") {
    throw Object.assign(new Error("حدد صراحةً ما إذا كان الفيديو مخصصًا للأطفال وما إذا كان يتضمن محتوى اصطناعيًا واقعيًا."), { status: 400 });
  }
  const publishAt = typeof input.publishAt === "string" ? input.publishAt : "";
  const scheduleApproval = input.scheduleApproval === true;
  if (publishAt) {
    const publishAtMs = Date.parse(publishAt);
    if (privacyStatus !== "private" || !scheduleApproval || !Number.isFinite(publishAtMs) || publishAtMs < Date.now() + 15 * 60 * 1000) {
      throw Object.assign(new Error("الجدولة تتطلب خصوصية «خاص» وموعدًا بعد 15 دقيقة على الأقل وتأكيدًا صريحًا."), { status: 400 });
    }
  }
  if (privacyStatus === "public" && input.publishApproval !== true) {
    throw Object.assign(new Error("النشر العام يتطلب تأكيدًا صريحًا منفصلًا من المالك."), { status: 403 });
  }
  const categoryId = input.categoryId === undefined ? "" : String(input.categoryId);
  if (categoryId && !/^\d{1,3}$/.test(categoryId)) {
    throw Object.assign(new Error("تصنيف YouTube غير صالح."), { status: 400 });
  }
  return {
    title,
    description,
    runId,
    reviewApprovedAt,
    mimeType,
    fileSize,
    privacyStatus,
    tags: tags.map(tag => tag.trim()),
    categoryId,
    selfDeclaredMadeForKids: input.selfDeclaredMadeForKids,
    containsSyntheticMedia: input.containsSyntheticMedia,
    publishAt,
    scheduleApproval,
    publishApproval: privacyStatus === "public" && input.publishApproval === true
  };
}

export function buildVideoResource(metadata) {
  const snippet = {
    title: metadata.title,
    description: metadata.description,
    tags: metadata.tags
  };
  if (metadata.categoryId) snippet.categoryId = metadata.categoryId;
  return {
    snippet,
    status: {
      privacyStatus: metadata.privacyStatus,
      selfDeclaredMadeForKids: metadata.selfDeclaredMadeForKids,
      containsSyntheticMedia: metadata.containsSyntheticMedia,
      ...(metadata.publishAt ? { publishAt: metadata.publishAt } : {})
    }
  };
}

export function isAllowedResumableUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "www.googleapis.com" &&
      url.pathname === "/upload/youtube/v3/videos" && url.searchParams.has("upload_id");
  } catch {
    return false;
  }
}

export function oauthAuthorizationUrl(env, request, state, challenge) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", env.JON2_YOUTUBE_CLIENT_ID);
  url.searchParams.set("redirect_uri", callbackUri(request));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", YOUTUBE_UPLOAD_SCOPE);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export async function getUploadSession(db, sessionId) {
  return db.prepare(
    "SELECT * FROM jon2_youtube_upload_sessions WHERE session_id = ? AND owner_id = ? LIMIT 1"
  ).bind(sessionId, OWNER_ID).first();
}

export async function getUploadUrl(session, secret) {
  return decryptStoredSecret(session, secret, "upload_url_iv", "upload_url_ciphertext");
}

export async function getUploadAccessToken(db, session, env) {
  const expiry = Date.parse(session.access_token_expires_at || "");
  if (Number.isFinite(expiry) && expiry > Date.now() + 60 * 1000 &&
      session.access_token_iv && session.access_token_ciphertext) {
    return decryptStoredSecret(session, env.JON2_SESSION_SECRET, "access_token_iv", "access_token_ciphertext");
  }
  const connection = await db.prepare(
    "SELECT refresh_token_iv, refresh_token_ciphertext, scopes FROM jon2_youtube_connections WHERE owner_id = ? LIMIT 1"
  ).bind(OWNER_ID).first();
  if (!connection || !(connection.scopes || "").split(/\s+/).includes(YOUTUBE_UPLOAD_SCOPE)) {
    throw Object.assign(new Error("إذن رفع YouTube غير متاح. أعد ربط القناة."), { status: 401 });
  }
  const refreshToken = await decryptRefreshToken(connection, env.JON2_SESSION_SECRET);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.JON2_YOUTUBE_CLIENT_ID,
      client_secret: env.JON2_YOUTUBE_CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: "refresh_token"
    })
  });
  const token = await response.json().catch(() => ({}));
  if (!response.ok || typeof token.access_token !== "string") {
    throw Object.assign(new Error("تعذر تجديد إذن YouTube. افصل القناة ثم أعد ربطها."), { status: 401 });
  }
  const encrypted = await encryptStoredSecret(token.access_token, env.JON2_SESSION_SECRET);
  const expiresAt = new Date(Date.now() + Math.max(60, Number(token.expires_in) || 3600) * 1000).toISOString();
  await db.prepare(
    "UPDATE jon2_youtube_upload_sessions SET access_token_iv = ?, access_token_ciphertext = ?, access_token_expires_at = ?, updated_at = ? WHERE session_id = ? AND owner_id = ?"
  ).bind(encrypted.iv, encrypted.ciphertext, expiresAt, new Date().toISOString(), session.session_id, OWNER_ID).run();
  session.access_token_iv = encrypted.iv;
  session.access_token_ciphertext = encrypted.ciphertext;
  session.access_token_expires_at = expiresAt;
  return token.access_token;
}

export async function completeUploadSession(db, session, videoId) {
  if (typeof videoId !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    throw new Error("لم يرجع YouTube معرّف فيديو صالحًا.");
  }
  await db.prepare(
    "UPDATE jon2_youtube_upload_sessions SET status = 'completed', video_id = ?, upload_url_iv = NULL, upload_url_ciphertext = NULL, access_token_iv = NULL, access_token_ciphertext = NULL, access_token_expires_at = NULL, updated_at = ? WHERE session_id = ? AND owner_id = ?"
  ).bind(videoId, new Date().toISOString(), session.session_id, OWNER_ID).run();
  return videoId;
}

export async function expireUploadSession(db, session) {
  await db.prepare(
    "UPDATE jon2_youtube_upload_sessions SET status = 'expired', upload_url_iv = NULL, upload_url_ciphertext = NULL, access_token_iv = NULL, access_token_ciphertext = NULL, access_token_expires_at = NULL, updated_at = ? WHERE session_id = ? AND owner_id = ?"
  ).bind(new Date().toISOString(), session.session_id, OWNER_ID).run();
}
