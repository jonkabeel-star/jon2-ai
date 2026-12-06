import { json, requireOwner, requireVideoDb, readJson, OWNER_ID } from "./_shared.js";

export async function onRequestPost({ request, env }) {
  const denied = await requireOwner(request, env, true);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  try {
    const input = await readJson(request);
    const runId = typeof input.runId === "string" ? input.runId : "";
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(runId)) {
      return json(400, { error: "معرّف التشغيل غير صالح." });
    }
    const approvedAt = new Date().toISOString();
    await env.JON2_VIDEO_DB.prepare(
      "INSERT INTO jon2_automation_run_reviews (owner_id, run_id, approved_at, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(owner_id, run_id) DO UPDATE SET approved_at = excluded.approved_at, created_at = excluded.created_at"
    ).bind(OWNER_ID, runId, approvedAt, approvedAt).run();
    return json(200, { runId, approvedAt, storedOnServer: true });
  } catch {
    return json(503, { error: "تعذر حفظ اعتماد المراجعة على الخادم. تأكد من تطبيق ترحيل 0005." });
  }
}
