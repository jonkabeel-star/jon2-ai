import { json, requireOwner, requireVideoDb, OWNER_ID } from "./_shared.js";

export async function onRequestGet({ request, env }) {
  const denied = await requireOwner(request, env);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  try {
    const row = await env.JON2_VIDEO_DB.prepare(
      "SELECT scopes, updated_at FROM jon2_youtube_connections WHERE owner_id = ? LIMIT 1"
    ).bind(OWNER_ID).first();
    return json(200, {
      connected: Boolean(row),
      scopes: row?.scopes ? row.scopes.split(/\s+/).filter(Boolean) : [],
      updatedAt: row?.updated_at || null
    });
  } catch {
    return json(503, { error: "تعذر قراءة حالة ربط YouTube. تأكد من تطبيق ترحيل قاعدة البيانات." });
  }
}
