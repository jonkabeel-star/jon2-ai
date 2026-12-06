import {
  json, requireOwner, requireVideoDb, readJson, OWNER_ID, hasYoutubeConfig,
  normalizeUploadMetadata, buildVideoResource, decryptRefreshToken,
  encryptStoredSecret, randomBase64Url, isAllowedResumableUrl, YOUTUBE_UPLOAD_SCOPE
} from "./_shared.js";

export async function onRequestPost({ request, env }) {
  const denied = await requireOwner(request, env, true);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  if (!hasYoutubeConfig(env)) return json(503, { error: "إعداد OAuth الخاص بـ YouTube غير مكتمل." });
  try {
    const metadata = normalizeUploadMetadata(await readJson(request));
    const review = await env.JON2_VIDEO_DB.prepare(
      "SELECT approved_at FROM jon2_automation_run_reviews WHERE owner_id = ? AND run_id = ? LIMIT 1"
    ).bind(OWNER_ID, metadata.runId).first();
    if (!review || !review.approved_at || !Number.isFinite(Date.parse(review.approved_at)) ||
        Date.parse(review.approved_at) > Date.now() + 60 * 1000) {
      return json(403, { error: "لا يوجد اعتماد مراجعة محفوظ على الخادم لهذا التشغيل. أعد مشاهدة الفيديو واعتمده من جديد." });
    }
    metadata.reviewApprovedAt = review.approved_at;
    const connection = await env.JON2_VIDEO_DB.prepare(
      "SELECT refresh_token_iv, refresh_token_ciphertext, scopes FROM jon2_youtube_connections WHERE owner_id = ? LIMIT 1"
    ).bind(OWNER_ID).first();
    if (!connection) return json(409, { error: "اربط قناة YouTube أولًا." });
    if (!(connection.scopes || "").split(/\s+/).includes(YOUTUBE_UPLOAD_SCOPE)) {
      return json(403, { error: "القناة لم تمنح إذن رفع الفيديو. افصلها ثم أعد ربطها بالموافقة المطلوبة." });
    }
    const refreshToken = await decryptRefreshToken(connection, env.JON2_SESSION_SECRET);
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env.JON2_YOUTUBE_CLIENT_ID,
        client_secret: env.JON2_YOUTUBE_CLIENT_SECRET,
        refresh_token: refreshToken,
        grant_type: "refresh_token"
      })
    });
    const token = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || typeof token.access_token !== "string") {
      return json(401, { error: "تعذر تجديد إذن YouTube. افصل القناة ثم أعد ربطها." });
    }
    const uploadResponse = await fetch(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token.access_token,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Length": String(metadata.fileSize),
          "X-Upload-Content-Type": metadata.mimeType
        },
        body: JSON.stringify(buildVideoResource(metadata))
      }
    );
    const uploadUrl = uploadResponse.headers.get("Location") || "";
    if (!uploadResponse.ok || !isAllowedResumableUrl(uploadUrl)) {
      return json(502, { error: "رفض YouTube إنشاء جلسة رفع قابلة للاستئناف." });
    }
    const encryptedUrl = await encryptStoredSecret(uploadUrl, env.JON2_SESSION_SECRET);
    const encryptedAccessToken = await encryptStoredSecret(token.access_token, env.JON2_SESSION_SECRET);
    const now = new Date();
    const sessionId = randomBase64Url(24);
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    const accessTokenExpiresAt = new Date(now.getTime() + Math.max(60, Number(token.expires_in) || 3600) * 1000).toISOString();
    await env.JON2_VIDEO_DB.prepare(
      "INSERT INTO jon2_youtube_upload_sessions (session_id, owner_id, upload_url_iv, upload_url_ciphertext, access_token_iv, access_token_ciphertext, access_token_expires_at, file_size, mime_type, privacy_status, run_id, review_approved_at, publish_at, status, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'uploading', ?, ?, ?)"
    ).bind(
      sessionId, OWNER_ID, encryptedUrl.iv, encryptedUrl.ciphertext,
      encryptedAccessToken.iv, encryptedAccessToken.ciphertext, accessTokenExpiresAt,
      metadata.fileSize, metadata.mimeType, metadata.privacyStatus, metadata.runId,
      metadata.reviewApprovedAt, metadata.publishAt || null, expiresAt, now.toISOString(), now.toISOString()
    ).run();
    return json(200, {
      sessionId,
      fileSize: metadata.fileSize,
      mimeType: metadata.mimeType,
      privacyStatus: metadata.privacyStatus,
      publishAt: metadata.publishAt || null,
      expiresAt
    });
  } catch (error) {
    return json(error.status || 503, { error: error.status ? error.message : "تعذر إنشاء جلسة رفع YouTube." });
  }
}
