import {
  json, requireOwner, requireVideoDb, readJson, OWNER_ID, hasYoutubeConfig,
  normalizeUploadMetadata, buildVideoResource, decryptRefreshToken, isAllowedResumableUrl
} from "./_shared.js";

export async function onRequestPost({ request, env }) {
  const denied = await requireOwner(request, env, true);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  if (!hasYoutubeConfig(env)) return json(503, { error: "إعداد OAuth الخاص بـ YouTube غير مكتمل." });
  try {
    const metadata = normalizeUploadMetadata(await readJson(request));
    const connection = await env.JON2_VIDEO_DB.prepare(
      "SELECT refresh_token_iv, refresh_token_ciphertext, scopes FROM jon2_youtube_connections WHERE owner_id = ? LIMIT 1"
    ).bind(OWNER_ID).first();
    if (!connection) return json(409, { error: "اربط قناة YouTube أولًا." });
    if (!(connection.scopes || "").split(/\\s+/).includes("https://www.googleapis.com/auth/youtube.upload")) {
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
    return json(200, {
      uploadUrl,
      fileSize: metadata.fileSize,
      mimeType: metadata.mimeType,
      privacyStatus: metadata.privacyStatus
    });
  } catch (error) {
    return json(error.status || 503, { error: error.status ? error.message : "تعذر إنشاء جلسة رفع YouTube." });
  }
}
