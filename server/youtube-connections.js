"use strict";

const crypto = require("crypto");
const { Pool } = require("pg");
const oauth = require("./youtube-oauth");

const pool = process.env.DATABASE_URL ? new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === "require" ? { rejectUnauthorized: true } : undefined,
  max: 3,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
}) : null;
const COOKIE = "__Host-jon2_youtube_oauth";

function parseCookies(header = "") {
  const result = Object.create(null);
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index > 0) result[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return result;
}

function stateSecret(env = process.env) {
  const secret = env.YOUTUBE_OAUTH_STATE_SECRET || "";
  if (Buffer.byteLength(secret) < 32) throw Object.assign(new Error("يلزم سر جلسة OAuth بطول 32 بايت على الأقل."), { status: 503 });
  return secret;
}

function sealState(payload, env = process.env) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto.createHmac("sha256", stateSecret(env)).update(body).digest("base64url");
  return `${body}.${signature}`;
}

function openState(token, env = process.env) {
  if (typeof token !== "string" || token.length > 2000) throw new Error("جلسة ربط YouTube غير صالحة.");
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra) throw new Error("جلسة ربط YouTube غير صالحة.");
  const expected = crypto.createHmac("sha256", stateSecret(env)).update(body).digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) throw new Error("تعذر التحقق من جلسة ربط YouTube.");
  const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  if (!payload.exp || payload.exp < Date.now()) throw new Error("انتهت صلاحية جلسة ربط YouTube.");
  return payload;
}

function setOAuthCookie(res, token) {
  res.setHeader("Set-Cookie", `${COOKIE}=${encodeURIComponent(token)}; Path=/api/youtube/oauth/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
}

function clearOAuthCookie(res) {
  res.setHeader("Set-Cookie", `${COOKIE}=; Path=/api/youtube/oauth/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
}

function requirePool() {
  if (!pool) throw Object.assign(new Error("قاعدة PostgreSQL غير مهيأة لحفظ اتصال YouTube."), { status: 503 });
  return pool;
}

function beginConnect(req, res, session, env = process.env) {
  const pkce = oauth.createPkce();
  const signed = sealState({
    state: pkce.state,
    verifier: pkce.verifier,
    userId: session.user_id,
    sessionId: session.session_id,
    exp: Date.now() + 10 * 60 * 1000
  }, env);
  setOAuthCookie(res, signed);
  return { authorizationUrl: oauth.buildAuthorizationUrl(pkce, env), expiresIn: 600 };
}

async function completeConnect(req, res, session, query, env = process.env) {
  requirePool();
  const cookie = parseCookies(req.headers.cookie || "")[COOKIE] || "";
  const saved = openState(cookie, env);
  if (!session || saved.userId !== session.user_id || saved.sessionId !== session.session_id) {
    throw Object.assign(new Error("جلسة المستخدم تغيرت. ابدأ ربط YouTube من جديد."), { status: 403 });
  }
  if (!query.state || query.state !== saved.state) throw Object.assign(new Error("فشل التحقق من OAuth state."), { status: 403 });
  if (query.error) throw Object.assign(new Error("تم إلغاء تفويض Google أو رفضه."), { status: 400 });
  if (!query.code) throw Object.assign(new Error("لم يصل رمز تفويض Google."), { status: 400 });
  const tokens = await oauth.exchangeAuthorizationCode(query.code, saved.verifier, env);
  const channel = await oauth.fetchAuthorizedChannel(tokens.accessToken);
  const encrypted = tokens.refreshToken ? oauth.encryptRefreshToken(tokens.refreshToken, env) : null;
  const db = requirePool();
  if (!encrypted) {
    const existing = await db.query("SELECT id FROM youtube_connections WHERE user_id = $1 AND channel_id = $2 AND revoked_at IS NULL", [session.user_id, channel.channelId]);
    if (!existing.rowCount) throw Object.assign(new Error("لم تُرجع Google رمز تحديث. أعد التفويض مع الموافقة على الوصول دون اتصال."), { status: 502 });
    await db.query("UPDATE youtube_connections SET channel_title = $1, granted_scopes = $2, connected_at = now() WHERE id = $3 AND user_id = $4", [channel.channelTitle, tokens.scopes, existing.rows[0].id]);
    clearOAuthCookie(res);
    return { connected: true, channel };
  }
  await db.query(
    `INSERT INTO youtube_connections
       (user_id, channel_id, channel_title, refresh_token_ciphertext, encryption_key_version, granted_scopes, revoked_at)
     VALUES ($1, $2, $3, $4, $5, $6, NULL)
     ON CONFLICT (user_id, channel_id) DO UPDATE SET
       channel_title = EXCLUDED.channel_title,
       refresh_token_ciphertext = COALESCE(EXCLUDED.refresh_token_ciphertext, youtube_connections.refresh_token_ciphertext),
       encryption_key_version = COALESCE(EXCLUDED.encryption_key_version, youtube_connections.encryption_key_version),
       granted_scopes = EXCLUDED.granted_scopes,
       revoked_at = NULL,
       connected_at = now()`,
    [session.user_id, channel.channelId, channel.channelTitle, encrypted?.ciphertext || null, encrypted?.keyVersion || null, tokens.scopes]
  );
  clearOAuthCookie(res);
  return { connected: true, channel };
}

async function listConnections(userId) {
  const db = requirePool();
  const result = await db.query(
    `SELECT id, channel_id, channel_title, granted_scopes, connected_at
     FROM youtube_connections WHERE user_id = $1 AND revoked_at IS NULL ORDER BY connected_at DESC`,
    [userId]
  );
  return result.rows;
}

async function disconnect(userId, connectionId) {
  const db = requirePool();
  const result = await db.query(
    `UPDATE youtube_connections SET revoked_at = now()
     WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL RETURNING id`,
    [connectionId, userId]
  );
  return { disconnected: Boolean(result.rowCount) };
}

async function getAccessToken(userId, connectionId, env = process.env) {
  const db = requirePool();
  const result = await db.query(
    `SELECT refresh_token_ciphertext FROM youtube_connections
     WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL LIMIT 1`,
    [connectionId, userId]
  );
  if (!result.rowCount) throw Object.assign(new Error("اتصال YouTube غير موجود أو ملغى."), { status: 404 });
  const refreshToken = oauth.decryptRefreshToken(result.rows[0].refresh_token_ciphertext, env);
  const cfg = {
    client_id: env.GOOGLE_CLIENT_ID || "",
    client_secret: env.GOOGLE_CLIENT_SECRET || "",
    refresh_token: refreshToken,
    grant_type: "refresh_token"
  };
  if (!cfg.client_id || !cfg.client_secret) throw Object.assign(new Error("إعداد Google OAuth غير مكتمل."), { status: 503 });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(cfg),
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw Object.assign(new Error("تعذر تجديد صلاحية YouTube. أعد ربط القناة."), { status: 502 });
  return data.access_token;
}

module.exports = { beginConnect, completeConnect, listConnections, disconnect, getAccessToken, clearOAuthCookie, sealState, openState };
