import { json, requireOwner, requireVideoDb, OWNER_ID, decryptRefreshToken } from "./_shared.js";

export async function onRequestPost({ request, env }) {
  const denied = await requireOwner(request, env, true);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  try {
    const row = await env.JON2_VIDEO_DB.prepare(
      "SELECT refresh_token_iv, refresh_token_ciphertext FROM jon2_youtube_connections WHERE owner_id = ? LIMIT 1"
    ).bind(OWNER_ID).first();
    let googleGrantRevoked = false;
    if (row) {
      try {
        const refreshToken = await decryptRefreshToken(row, env.JON2_SESSION_SECRET);
        const response = await fetch("https://oauth2.googleapis.com/revoke", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token: refreshToken })
        });
        googleGrantRevoked = response.ok;
      } catch {
        googleGrantRevoked = false;
      }
    }
    await env.JON2_VIDEO_DB.prepare(
      "DELETE FROM jon2_youtube_connections WHERE owner_id = ?"
    ).bind(OWNER_ID).run();
    await env.JON2_VIDEO_DB.prepare(
      "UPDATE jon2_youtube_upload_sessions SET status = 'expired', upload_url_iv = NULL, upload_url_ciphertext = NULL, access_token_iv = NULL, access_token_ciphertext = NULL, access_token_expires_at = NULL, updated_at = ? WHERE owner_id = ? AND status = 'uploading'"
    ).bind(new Date().toISOString(), OWNER_ID).run();
    await env.JON2_VIDEO_DB.prepare(
      "DELETE FROM jon2_youtube_oauth_states WHERE owner_id = ?"
    ).bind(OWNER_ID).run();
    return json(200, { disconnected: true, googleGrantRevoked });
  } catch {
    return json(503, { error: "تعذر فصل قناة YouTube وحذف رمزها المحلي." });
  }
}
