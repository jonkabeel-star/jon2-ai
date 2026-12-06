import { json, requireOwner, requireVideoDb, OWNER_ID } from "../_shared.js";

const validId = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || "");

export async function onRequestGet({ request, env, params }) {
  const denied = await requireOwner(request, env);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  const id = String(params.id || "");
  if (!validId(id)) return json(400, { error: "معرّف المشروع غير صالح." });
  try {
    const row = await env.JON2_VIDEO_DB.prepare(
      "SELECT id, title, status, payload_json, created_at, updated_at FROM jon2_video_projects WHERE id = ? AND owner_id = ? LIMIT 1"
    ).bind(id, OWNER_ID).first();
    if (!row) return json(404, { error: "المشروع غير موجود." });
    let project;
    try { project = JSON.parse(row.payload_json); }
    catch { return json(500, { error: "بيانات المشروع المحفوظة تالفة." }); }
    return json(200, { project });
  } catch {
    return json(503, { error: "تعذر تحميل المشروع." });
  }
}
