import { json, requireOwner, requireVideoDb, OWNER_ID } from "./_shared.js";

export async function onRequestPost({ request, env }) {
  const denied = await requireOwner(request, env, true);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  try {
    await env.JON2_VIDEO_DB.prepare(
      "DELETE FROM jon2_youtube_connections WHERE owner_id = ?"
    ).bind(OWNER_ID).run();
    await env.JON2_VIDEO_DB.prepare(
      "DELETE FROM jon2_youtube_oauth_states WHERE owner_id = ?"
    ).bind(OWNER_ID).run();
    return json(200, { disconnected: true });
  } catch {
    return json(503, { error: "تعذر فصل قناة YouTube." });
  }
}
