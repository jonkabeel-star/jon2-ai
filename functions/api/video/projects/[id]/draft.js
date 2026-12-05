import { json, requireOwner, requireVideoDb, readJson, OWNER_ID } from "../../_shared.js";

const validId = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || "");
const languages = new Set(["ar-EG", "ar", "en"]);
const durations = new Set([60, 180, 300, 600]);

export async function onRequestPost({ request, env, params }) {
  const denied = await requireOwner(request, env, true);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  const id = String(params.id || "");
  if (!validId(id)) return json(400, { error: "معرّف المشروع غير صالح." });
  try {
    const input = await readJson(request);
    const title = typeof input.title === "string" ? input.title.trim() : "";
    const idea = typeof input.idea === "string" ? input.idea.trim() : "";
    const audience = typeof input.audience === "string" ? input.audience.trim() : "";
    const language = input.language;
    const durationSeconds = Number(input.durationSeconds);
    const genre = typeof input.genre === "string" ? input.genre.trim().slice(0, 80) : "general";
    if (!title || title.length > 100 || idea.length < 20 || idea.length > 3000 ||
        !audience || audience.length > 120 || !languages.has(language) ||
        !durations.has(durationSeconds)) {
      return json(400, { error: "بيانات مسودة الفيديو غير صالحة." });
    }
    const row = await env.JON2_VIDEO_DB.prepare(
      "SELECT payload_json, status FROM jon2_video_projects WHERE id = ? AND owner_id = ? LIMIT 1"
    ).bind(id, OWNER_ID).first();
    if (!row) return json(404, { error: "المشروع غير موجود." });
    if (row.status !== "draft") return json(409, { error: "لا يمكن تعديل مشروع لم يعد مسودة." });
    const project = JSON.parse(row.payload_json);
    if (project.stage !== "idea") return json(409, { error: "لا يمكن تعديل الفكرة بعد بدء مراحل الإنتاج." });
    Object.assign(project, { title, idea, audience, language, durationSeconds, genre, updatedAt: new Date().toISOString() });
    await env.JON2_VIDEO_DB.prepare(
      "UPDATE jon2_video_projects SET title = ?, payload_json = ?, updated_at = ? WHERE id = ? AND owner_id = ? AND status = 'draft'"
    ).bind(title, JSON.stringify(project), project.updatedAt, id, OWNER_ID).run();
    return json(200, { project });
  } catch (error) {
    return json(error.status || 503, { error: error.status ? error.message : "تعذر تحديث مسودة الفيديو." });
  }
}
