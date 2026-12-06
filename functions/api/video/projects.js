import { json, requireOwner, requireVideoDb, readJson, normalizeProject, OWNER_ID } from "./_shared.js";

export async function onRequestGet({ request, env }) {
  const denied = await requireOwner(request, env);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  try {
    const result = await env.JON2_VIDEO_DB.prepare(
      "SELECT id, title, status, created_at, updated_at FROM jon2_video_projects WHERE owner_id = ? ORDER BY updated_at DESC LIMIT 100"
    ).bind(OWNER_ID).all();
    return json(200, { projects: result.results || [] });
  } catch {
    return json(503, { error: "تعذر قراءة مشاريع الفيديو من قاعدة البيانات." });
  }
}

export async function onRequestPost({ request, env }) {
  const denied = await requireOwner(request, env, true);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  try {
    const project = normalizeProject(await readJson(request));
    await env.JON2_VIDEO_DB.prepare(
      "INSERT INTO jon2_video_projects (id, owner_id, title, status, payload_json, created_at, updated_at) VALUES (?, ?, ?, 'draft', ?, ?, ?)"
    ).bind(project.id, OWNER_ID, project.title, JSON.stringify(project), project.createdAt, project.updatedAt).run();
    return json(201, { project });
  } catch (error) {
    return json(error.status || 503, { error: error.status ? error.message : "تعذر حفظ مشروع الفيديو." });
  }
}
