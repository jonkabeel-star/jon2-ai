import {
  json, requireOwnerBinaryWrite, requireVideoDb, OWNER_ID, getUploadSession,
  getUploadUrl, getUploadAccessToken, completeUploadSession, expireUploadSession
} from "./_shared.js";

const MAX_CHUNK_BYTES = 8 * 1024 * 1024;
const CHUNK_ALIGNMENT = 256 * 1024;

export async function onRequestPut({ request, env }) {
  const denied = await requireOwnerBinaryWrite(request, env);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  const sessionId = new URL(request.url).searchParams.get("sessionId") || "";
  if (!/^[A-Za-z0-9_-]{32}$/.test(sessionId)) return json(400, { error: "معرّف جلسة الرفع غير صالح." });
  try {
    const session = await getUploadSession(env.JON2_VIDEO_DB, sessionId);
    if (!session) return json(404, { error: "جلسة الرفع غير موجودة." });
    if (session.status === "completed") return json(200, { complete: true, videoId: session.video_id });
    if (session.status !== "uploading" || Date.parse(session.expires_at) <= Date.now()) {
      await expireUploadSession(env.JON2_VIDEO_DB, session);
      return json(410, { error: "انتهت صلاحية جلسة الرفع. أنشئ جلسة جديدة." });
    }
    const range = request.headers.get("Content-Range") || "";
    const match = range.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
    if (!match) return json(400, { error: "ترويسة Content-Range غير صالحة." });
    const start = Number(match[1]);
    const end = Number(match[2]);
    const total = Number(match[3]);
    const chunkLength = end - start + 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || total !== session.file_size ||
        start < 0 || end < start || end >= total || chunkLength > MAX_CHUNK_BYTES ||
        (end !== total - 1 && chunkLength % CHUNK_ALIGNMENT !== 0)) {
      return json(400, { error: "نطاق جزء الفيديو أو حجمه غير صالح." });
    }
    const contentType = request.headers.get("Content-Type") || "application/octet-stream";
    if (contentType !== session.mime_type) return json(415, { error: "نوع ملف الرفع لا يطابق الجلسة." });
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength !== chunkLength) return json(400, { error: "حجم البيانات لا يطابق نطاق الجزء." });

    const uploadUrl = await getUploadUrl(session, env.JON2_SESSION_SECRET);
    const accessToken = await getUploadAccessToken(env.JON2_VIDEO_DB, session, env);
    const upstream = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        Authorization: "Bearer " + accessToken,
        "Content-Type": session.mime_type,
        "Content-Range": range
      },
      body: bytes
    });
    if (upstream.status === 308) {
      const serverRange = upstream.headers.get("Range");
      await env.JON2_VIDEO_DB.prepare(
        "UPDATE jon2_youtube_upload_sessions SET updated_at = ? WHERE session_id = ? AND owner_id = ?"
      ).bind(new Date().toISOString(), sessionId, OWNER_ID).run();
      return json(200, { complete: false, range: serverRange });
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
    return json(502, { error: "أعاد YouTube رمز HTTP " + upstream.status + " أثناء الرفع." });
  } catch (error) {
    return json(error.status || 502, { error: error.status ? error.message : "تعذر تمرير جزء الفيديو إلى YouTube." });
  }
}
