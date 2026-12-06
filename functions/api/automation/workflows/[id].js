import { json, requireOwner, requireVideoDb, readJson, normalizeWorkflow, validWorkflowId, OWNER_ID } from "../_shared.js";

export async function onRequestGet({ request, env, params }) {
  const denied = await requireOwner(request, env);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  const id = String(params.id || "");
  if (!validWorkflowId(id)) return json(400, { error: "معرّف سير العمل غير صالح." });
  try {
    const row = await env.JON2_VIDEO_DB.prepare(
      "SELECT workflow_json FROM jon2_automation_workflows WHERE id = ? AND owner_id = ? AND status != 'archived' LIMIT 1"
    ).bind(id, OWNER_ID).first();
    if (!row) return json(404, { error: "سير العمل غير موجود." });
    try { return json(200, { workflow: JSON.parse(row.workflow_json) }); }
    catch { return json(500, { error: "بيانات سير العمل المحفوظة تالفة." }); }
  } catch {
    return json(503, { error: "تعذر تحميل سير العمل. تأكد من تطبيق ترحيل قاعدة البيانات." });
  }
}

export async function onRequestPut({ request, env, params }) {
  const denied = await requireOwner(request, env, true);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  const id = String(params.id || "");
  if (!validWorkflowId(id)) return json(400, { error: "معرّف سير العمل غير صالح." });
  try {
    const workflow = normalizeWorkflow(await readJson(request), id);
    const result = await env.JON2_VIDEO_DB.prepare(
      "UPDATE jon2_automation_workflows SET name = ?, description = ?, workflow_json = ?, updated_at = ? WHERE id = ? AND owner_id = ? AND status = 'draft'"
    ).bind(workflow.name, workflow.description, JSON.stringify(workflow), workflow.updatedAt, id, OWNER_ID).run();
    if (Number(result.meta?.changes || 0) !== 1) return json(404, { error: "المسودة غير موجودة أو لم تعد قابلة للتعديل." });
    return json(200, { workflow });
  } catch (error) {
    return json(error.status || 503, { error: error.status ? error.message : "تعذر تحديث سير العمل." });
  }
}

export async function onRequestDelete({ request, env, params }) {
  const denied = await requireOwner(request, env, true);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  const id = String(params.id || "");
  if (!validWorkflowId(id)) return json(400, { error: "معرّف سير العمل غير صالح." });
  try {
    const result = await env.JON2_VIDEO_DB.prepare(
      "UPDATE jon2_automation_workflows SET status = 'archived', updated_at = ? WHERE id = ? AND owner_id = ? AND status != 'archived'"
    ).bind(new Date().toISOString(), id, OWNER_ID).run();
    return Number(result.meta?.changes || 0) === 1
      ? json(200, { archived: true })
      : json(404, { error: "سير العمل غير موجود." });
  } catch {
    return json(503, { error: "تعذر أرشفة سير العمل." });
  }
}
