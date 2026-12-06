import { json, requireOwner, requireVideoDb, readJson, normalizeWorkflow, OWNER_ID } from "./_shared.js";

export async function onRequestGet({ request, env }) {
  const denied = await requireOwner(request, env);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  try {
    const result = await env.JON2_VIDEO_DB.prepare(
      "SELECT id, name, description, status, created_at, updated_at FROM jon2_automation_workflows WHERE owner_id = ? AND status != 'archived' ORDER BY updated_at DESC LIMIT 100"
    ).bind(OWNER_ID).all();
    return json(200, { workflows: result.results || [] });
  } catch {
    return json(503, { error: "تعذر قراءة مسارات الأتمتة. تأكد من تطبيق ترحيل قاعدة البيانات." });
  }
}

export async function onRequestPost({ request, env }) {
  const denied = await requireOwner(request, env, true);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  try {
    const workflow = normalizeWorkflow(await readJson(request));
    const now = workflow.updatedAt;
    await env.JON2_VIDEO_DB.prepare(
      "INSERT INTO jon2_automation_workflows (id, owner_id, name, description, status, workflow_json, created_at, updated_at) VALUES (?, ?, ?, ?, 'draft', ?, ?, ?)"
    ).bind(workflow.id, OWNER_ID, workflow.name, workflow.description, JSON.stringify(workflow), workflow.createdAt, now).run();
    return json(201, { workflow });
  } catch (error) {
    return json(error.status || 503, { error: error.status ? error.message : "تعذر حفظ سير العمل." });
  }
}
