import {
  requireOwner, requireVideoDb, hasYoutubeConfig, randomBase64Url,
  sha256Base64Url, oauthAuthorizationUrl, OWNER_ID
} from "./_shared.js";

export async function onRequestGet({ request, env }) {
  const denied = await requireOwner(request, env);
  if (denied) return denied;
  const unavailable = requireVideoDb(env);
  if (unavailable) return unavailable;
  if (!hasYoutubeConfig(env)) {
    return new Response("إعداد ربط YouTube غير مكتمل في بيئة Preview.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
    });
  }
  try {
    const state = randomBase64Url(32);
    const verifier = randomBase64Url(32);
    const challenge = await sha256Base64Url(verifier);
    const stateHash = await sha256Base64Url(state);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
    await env.JON2_VIDEO_DB.prepare(
      "DELETE FROM jon2_youtube_oauth_states WHERE expires_at <= ?"
    ).bind(now.toISOString()).run();
    await env.JON2_VIDEO_DB.prepare(
      "INSERT INTO jon2_youtube_oauth_states (state_hash, owner_id, code_verifier, expires_at, created_at) VALUES (?, ?, ?, ?, ?)"
    ).bind(stateHash, OWNER_ID, verifier, expiresAt, now.toISOString()).run();
    return new Response(null, {
      status: 302,
      headers: {
        Location: oauthAuthorizationUrl(env, request, state, challenge),
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer"
      }
    });
  } catch {
    return new Response("تعذر بدء ربط قناة YouTube.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
    });
  }
}
