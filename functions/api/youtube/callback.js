import {
  requireVideoDb, hasYoutubeConfig, sha256Base64Url, encryptRefreshToken,
  YOUTUBE_UPLOAD_SCOPE
} from "./_shared.js";

function finish(request, result) {
  const target = new URL("/local-video-renderer.html", request.url);
  target.searchParams.set("youtube", result);
  return new Response(null, {
    status: 303,
    headers: { Location: target.toString(), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" }
  });
}

export async function onRequestGet({ request, env }) {
  const unavailable = requireVideoDb(env);
  if (unavailable || !hasYoutubeConfig(env)) return finish(request, "setup-required");
  const params = new URL(request.url).searchParams;
  const state = params.get("state") || "";
  const code = params.get("code") || "";
  if (state.length < 32 || state.length > 256) return finish(request, "invalid-state");
  try {
    const stateHash = await sha256Base64Url(state);
    const now = new Date().toISOString();
    const pending = await env.JON2_VIDEO_DB.prepare(
      "SELECT owner_id, code_verifier FROM jon2_youtube_oauth_states WHERE state_hash = ? AND expires_at > ? LIMIT 1"
    ).bind(stateHash, now).first();
    if (!pending) return finish(request, "invalid-state");
    await env.JON2_VIDEO_DB.prepare(
      "DELETE FROM jon2_youtube_oauth_states WHERE state_hash = ?"
    ).bind(stateHash).run();
    if (params.has("error") || !code || code.length > 4096) return finish(request, "denied");

    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.JON2_YOUTUBE_CLIENT_ID,
        client_secret: env.JON2_YOUTUBE_CLIENT_SECRET,
        redirect_uri: new URL("/api/youtube/callback", request.url).toString(),
        grant_type: "authorization_code",
        code_verifier: pending.code_verifier
      })
    });
    const tokens = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || typeof tokens.access_token !== "string") return finish(request, "token-exchange-failed");
    const scopes = typeof tokens.scope === "string" ? tokens.scope.split(/\s+/).filter(Boolean) : [];
    if (scopes.length && !scopes.includes(YOUTUBE_UPLOAD_SCOPE)) return finish(request, "scope-missing");

    let refreshToken = typeof tokens.refresh_token === "string" ? tokens.refresh_token : "";
    if (!refreshToken) {
      const existing = await env.JON2_VIDEO_DB.prepare(
        "SELECT refresh_token_iv, refresh_token_ciphertext FROM jon2_youtube_connections WHERE owner_id = ? LIMIT 1"
      ).bind(pending.owner_id).first();
      if (!existing) return finish(request, "refresh-token-missing");
      const { decryptRefreshToken } = await import("./_shared.js");
      refreshToken = await decryptRefreshToken(existing, env.JON2_SESSION_SECRET);
    }
    const encrypted = await encryptRefreshToken(refreshToken, env.JON2_SESSION_SECRET);
    await env.JON2_VIDEO_DB.prepare(
      "INSERT INTO jon2_youtube_connections (owner_id, refresh_token_iv, refresh_token_ciphertext, scopes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(owner_id) DO UPDATE SET refresh_token_iv = excluded.refresh_token_iv, refresh_token_ciphertext = excluded.refresh_token_ciphertext, scopes = excluded.scopes, updated_at = excluded.updated_at"
    ).bind(pending.owner_id, encrypted.iv, encrypted.ciphertext, scopes.join(" "), now, now).run();
    return finish(request, "connected");
  } catch {
    return finish(request, "callback-failed");
  }
}
