import {
  json, requireOwner, requireVideoDb, readJson, getUploadSession,
  getUploadUrl, getUploadAccessToken, completeUploadSession, expireUploadSession
} from "./_shared.js";

export async function onRequestPost({ request, env }) {
  const denied = await requireOwner(request, env, true);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  try {
    const input = await readJson(request);
    const sessionId = typeof input.sessionId === "string" ? input.sessionId : "";
    if (!/^[A-Za-z0-9_-]{32}$/.test(sessionId)) return json(400, { error: "معرّف جلسة الرفع غير صالح." });
    const session = await getUploadSession(env.JON2_VIDEO_DB, sessionId);
    if (!session) return json(404, { error: "جلسة الرفع غير موجودة." });
    if (session.status === "completed") return json(200, { complete: true, videoId: session.video_id });
    if (session.status !== "uploading" || Date.parse(session.expires_at) <= Date.now()) {
      await expireUploadSession(env.JON2_VIDEO_DB, session);
      return json(410, { error: "انتهت صلاحية جلسة الرفع. أنشئ جلسة جديدة." });
    }
    const uploadUrl = await getUploadUrl(session, env.JON2_SESSION_SECRET);
    const accessToken = await getUploadAccessToken(env.JON2_VIDEO_DB, session, env);
    const upstream = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        Authorization: "Bearer " + accessToken,
        "Content-Type": session.mime_type,
        "Content-Range": "bytes */" + session.file_size
      },
      body: new Uint8Array(0)
    });
    if (upstream.status === 308) {
      return json(200, { complete: false, range: upstream.headers.get("Range") });
    }
    if (upstream.status === 200 || upstream.status === 201) {
      const video = await upstream.json().catch(() => ({}));
      const videoId = await completeUploadSession(env.JON2_VIDEO_DB, session, video.id);
      return json(200, { complete: true, videoId });
    }
    if (upstream.status === 404 || upstream.status === 410) {
      await expireUploadSession(env.JON2_VIDEO_DB, session);
      return json(410, { error: "انتهت صلاحية جلسة YouTube. أنشئ جلسة جديدة." });
    }
    return json(502, { error: "تعذر قراءة حالة الرفع من YouTube (HTTP " + upstream.status + ")." });
  } catch (error) {
    return json(error.status || 502, { error: error.status ? error.message : "تعذر التحقق من حالة جلسة الرفع." });
  }
}
