"use strict";

const crypto = require("crypto");
const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const YOUTUBE_API = "https://www.googleapis.com/youtube/v3";
const REQUIRED_SCOPES = [
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/youtube.upload"
];

function config(env = process.env) {
  const clientId = env.GOOGLE_CLIENT_ID || "";
  const clientSecret = env.GOOGLE_CLIENT_SECRET || "";
  const redirectUri = env.GOOGLE_REDIRECT_URI || "";
  if (!clientId || !clientSecret || !redirectUri) throw Object.assign(new Error("إعداد Google OAuth غير مكتمل على الخادم."), { status: 503 });
  const redirect = new URL(redirectUri);
  if (redirect.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(redirect.hostname)) {
    throw new Error("يجب أن يستخدم عنوان OAuth اتصال HTTPS.");
  }
  return { clientId, clientSecret, redirectUri: redirect.toString() };
}

function createPkce() {
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const state = crypto.randomBytes(32).toString("base64url");
  return { verifier, challenge, state };
}

function buildAuthorizationUrl(pkce, env = process.env) {
  const cfg = config(env);
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: "code",
    scope: REQUIRED_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state: pkce.state,
    code_challenge: pkce.challenge,
    code_challenge_method: "S256"
  });
  return `${GOOGLE_AUTH}?${params}`;
}

function encryptionKey(env = process.env) {
  const value = env.YOUTUBE_TOKEN_ENCRYPTION_KEY || "";
  const key = /^[a-f0-9]{64}$/i.test(value) ? Buffer.from(value, "hex") : Buffer.from(value, "base64");
  if (key.length !== 32) throw Object.assign(new Error("يلزم مفتاح تشفير YOUTUBE_TOKEN_ENCRYPTION_KEY بطول 32 بايت."), { status: 503 });
  return key;
}

function encryptRefreshToken(token, env = process.env) {
  if (typeof token !== "string" || token.length < 10) throw new TypeError("Google refresh token غير صالح.");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(env), iv);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return {
    ciphertext: Buffer.concat([iv, cipher.getAuthTag(), ciphertext]),
    keyVersion: env.YOUTUBE_TOKEN_KEY_VERSION || "v1"
  };
}

function decryptRefreshToken(payload, env = process.env) {
  const data = Buffer.from(payload);
  if (data.length < 29) throw new Error("بيانات الرمز المشفر غير صالحة.");
  const iv = data.subarray(0, 12);
  const tag = data.subarray(12, 28);
  const ciphertext = data.subarray(28);
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(env), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

async function exchangeAuthorizationCode(code, verifier, env = process.env) {
  const cfg = config(env);
  const body = new URLSearchParams({
    code,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    redirect_uri: cfg.redirectUri,
    grant_type: "authorization_code",
    code_verifier: verifier
  });
  const response = await fetch(GOOGLE_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw Object.assign(new Error("تعذر إكمال تفويض Google OAuth."), { status: 502 });
  const scopes = String(data.scope || "").split(/\s+/).filter(Boolean);
  if (!REQUIRED_SCOPES.every(scope => scopes.includes(scope))) {
    throw Object.assign(new Error("لم تمنح Google صلاحيات قراءة القناة ورفع الفيديو المطلوبة."), { status: 403 });
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || null,
    expiresIn: Number(data.expires_in) || 0,
    scopes
  };
}

async function fetchAuthorizedChannel(accessToken) {
  const params = new URLSearchParams({ part: "snippet,statistics", mine: "true" });
  const response = await fetch(`${YOUTUBE_API}/channels?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(12000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.items?.length) throw Object.assign(new Error("لم نتمكن من قراءة قناة YouTube المصرح بها."), { status: 502 });
  const channel = data.items[0];
  return {
    channelId: channel.id,
    channelTitle: String(channel.snippet?.title || "").slice(0, 200),
    description: String(channel.snippet?.description || "").slice(0, 1000),
    subscriberCount: Number(channel.statistics?.subscriberCount || 0),
    videoCount: Number(channel.statistics?.videoCount || 0),
    viewCount: Number(channel.statistics?.viewCount || 0)
  };
}


async function fetchChannelAnalysis(accessToken) {
  const channel = await fetchAuthorizedChannel(accessToken);
  const searchParams = new URLSearchParams({
    part: "snippet", channelId: channel.channelId, type: "video",
    order: "date", maxResults: "50"
  });
  const searchResponse = await fetch(`${YOUTUBE_API}/search?${searchParams}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15000)
  });
  const searchData = await searchResponse.json().catch(() => ({}));
  if (!searchResponse.ok) throw Object.assign(new Error("تعذر قراءة فيديوهات القناة."), { status: 502 });
  const ids = (searchData.items || []).map(item => item.id?.videoId).filter(Boolean);
  let videos = [];
  if (ids.length) {
    const params = new URLSearchParams({ part: "snippet,statistics,contentDetails", id: ids.join(",") });
    const response = await fetch(`${YOUTUBE_API}/videos?${params}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error("تعذر تحليل بيانات فيديوهات القناة."), { status: 502 });
    videos = (data.items || []).map(item => ({
      videoId: item.id,
      title: String(item.snippet?.title || "").slice(0, 200),
      description: String(item.snippet?.description || "").slice(0, 500),
      categoryId: item.snippet?.categoryId || "",
      publishedAt: item.snippet?.publishedAt || null,
      viewCount: Number(item.statistics?.viewCount || 0),
      likeCount: Number(item.statistics?.likeCount || 0),
      commentCount: Number(item.statistics?.commentCount || 0)
    }));
  }
  const titleTerms = new Map();
  for (const video of videos) {
    for (const term of video.title.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 2)) {
      titleTerms.set(term, (titleTerms.get(term) || 0) + 1);
    }
  }
  const topTerms = [...titleTerms.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([term, count]) => ({ term, count }));
  const averageViews = videos.length ? Math.round(videos.reduce((sum, video) => sum + video.viewCount, 0) / videos.length) : 0;
  return {
    channel,
    analyzedAt: new Date().toISOString(),
    sampleSize: videos.length,
    averageViews,
    topTitleTerms: topTerms,
    recentVideos: videos.slice(0, 20),
    limitations: ["التحليل يعتمد على بيانات القناة والفيديوهات العامة المتاحة عبر YouTube Data API.", "لا يتضمن YouTube Analytics أو بيانات ديموغرافية خاصة بالجمهور."]
  };
}

module.exports = {
  REQUIRED_SCOPES, createPkce, buildAuthorizationUrl, encryptRefreshToken,
  decryptRefreshToken, exchangeAuthorizationCode, fetchAuthorizedChannel
};
