import { json, requireOwner, requireVideoDb, readJson, normalizeStoryboard, OWNER_ID } from "../../_shared.js";

const validId = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || "");

export async function onRequestPost({ request, env, params }) {
  const denied = await requireOwner(request, env, true);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  const id = String(params.id || "");
  if (!validId(id)) return json(400, { error: "معرّف المشروع غير صالح." });
  try {
    const row = await env.JON2_VIDEO_DB.prepare(
      "SELECT payload_json, status FROM jon2_video_projects WHERE id = ? AND owner_id = ? LIMIT 1"
    ).bind(id, OWNER_ID).first();
    if (!row) return json(404, { error: "المشروع غير موجود." });
    if (row.status !== "draft") return json(409, { error: "لا يمكن تعديل مخطط مشروع لم يعد مسودة." });
    const project = JSON.parse(row.payload_json);
    if (project.stage !== "idea") return json(409, { error: "حفظ المخطط متاح في مرحلة الفكرة فقط." });
    const storyboard = normalizeStoryboard(project, await readJson(request));
    project.storyboard = storyboard;
    project.promptPack = storyboard.promptPack;
    project.updatedAt = new Date().toISOString();
    await env.JON2_VIDEO_DB.prepare(
      "UPDATE jon2_video_projects SET payload_json = ?, updated_at = ? WHERE id = ? AND owner_id = ? AND status = 'draft'"
    ).bind(JSON.stringify(project), project.updatedAt, id, OWNER_ID).run();
    return json(200, { project, generation: "not_run" });
  } catch (error) {
    return json(error.status || 503, { error: error.status ? error.message : "تعذر حفظ مخطط المشاهد." });
  }
}
