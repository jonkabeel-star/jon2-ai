"use strict";

// Jon2 AI API gateway.
// Security defaults: explicit CORS allowlist, bounded request bodies,
// simple per-process rate limiting, and server-side model URL configuration.
// Production authentication and shared rate limiting must be added before public launch.

const http = require("http");
const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const auth = require("./auth");
const releaseGate = require("./release-gate");
const youtubeConnections = require("./youtube-connections");
const { collectTrendCandidates } = require("./trend-sources");
const { generateVideoPackage } = require("./video-script");
const videoRepository = require("./video-repository");
const { normalizeChannelProfile } = require("./video-ideas");
const { validateVideoBrief } = require("./video-pipeline");

const PORT = Number(process.env.PORT) || 3000;
const AI_MODEL_URL = (process.env.AI_MODEL_URL || "").trim();
const DEFAULT_ORIGIN = "https://jonkabeel-star.github.io";
const ALLOWED_ORIGINS = new Set(
  (process.env.JON2_ALLOWED_ORIGINS || DEFAULT_ORIGIN)
    .split(",")
    .map(value => value.trim())
    .filter(Boolean)
);
const MAX_BODY_BYTES = 16 * 1024;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQUESTS = 12;
const TRUST_PROXY = process.env.TRUST_PROXY === "true";
const requestBuckets = new Map();

function send(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer"
  });
  res.end(JSON.stringify(data));
}

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (!origin) return true;
  const forwardedProto = req.headers["x-forwarded-proto"];
  const requestProtocol = typeof forwardedProto === "string"
    ? forwardedProto.split(",")[0].trim()
    : (req.socket.encrypted ? "https" : "http");
  let sameOrigin = false;
  try {
    const parsedOrigin = new URL(origin);
    sameOrigin = parsedOrigin.host === req.headers.host && parsedOrigin.protocol === `${requestProtocol}:`;
  } catch {}
  if (sameOrigin) return true;
  if (ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-CSRF-Token");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    return true;
  }
  return false;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    let bytes = 0;
    req.on("data", chunk => {
      bytes += chunk.length;
      if (bytes > MAX_BODY_BYTES) {
        reject(Object.assign(new Error("حجم الطلب أكبر من الحد المسموح."), { status: 413 }));
        req.destroy();
        return;
      }
      body += chunk.toString("utf8");
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(Object.assign(new Error("بيانات الطلب غير صالحة."), { status: 400 }));
      }
    });
    req.on("error", reject);
  });
}

function allowRequest(req) {
  const forwarded = TRUST_PROXY ? req.headers["x-forwarded-for"] : null;
  const ip = (typeof forwarded === "string" ? forwarded.split(",")[0].trim() : req.socket.remoteAddress) || "unknown";
  const now = Date.now();
  if (!requestBuckets.has(ip) && requestBuckets.size >= 5000) {
    for (const [key, value] of requestBuckets) {
      if (now - value.startedAt >= RATE_WINDOW_MS) requestBuckets.delete(key);
    }
    if (requestBuckets.size >= 5000) return false;
  }
  const current = requestBuckets.get(ip);
  if (!current || now - current.startedAt >= RATE_WINDOW_MS) {
    requestBuckets.set(ip, { startedAt: now, count: 1 });
    return true;
  }
  if (current.count >= RATE_MAX_REQUESTS) return false;
  current.count += 1;
  return true;
}

async function inspectOriginalRuntime() {
  const runtimeToken = (process.env.JON2_RUNTIME_TOKEN || "").trim();
  if (!AI_MODEL_URL || runtimeToken.length < 32) {
    return { api_ready: false, model_ready: false, model_status: "runtime_configuration_missing" };
  }
  try {
    const endpoint = new URL(AI_MODEL_URL);
    let runtimePath = endpoint.pathname;
    if (runtimePath.endsWith("/")) runtimePath = runtimePath.slice(0, -1);
    if (!runtimePath.endsWith("/v1/chat")) {
      return { api_ready: false, model_ready: false, model_status: "runtime_endpoint_must_be_v1_chat" };
    }
    endpoint.pathname = runtimePath.slice(0, -8) + "/v1/health";
    const response = await fetch(endpoint, {
      method: "GET",
      headers: { "Authorization": `Bearer ${runtimeToken}`, "Accept": "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return { api_ready: false, model_ready: false, model_status: "runtime_health_unavailable" };
    return {
      api_ready: data.api_ready === true,
      model_ready: data.model_ready === true,
      model_status: typeof data.model_status === "string" ? data.model_status : "unknown"
    };
  } catch {
    return { api_ready: false, model_ready: false, model_status: "runtime_unreachable" };
  }
}

async function askModel(message, history = [], sessionId = null) {
  const runtimeToken = (process.env.JON2_RUNTIME_TOKEN || "").trim();
  if (!AI_MODEL_URL || runtimeToken.length < 32) {
    throw Object.assign(
      new Error("اتصال عقل Jon2 الأصلي غير مكتمل. يلزم إعداد عنوان /v1/chat ورمز التشغيل الخاص."),
      { status: 503 }
    );
  }

  const response = await fetch(AI_MODEL_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${runtimeToken}`
    },
    body: JSON.stringify({
      contract_version: "1",
      message,
      history,
      session_id: sessionId
    }),
    signal: AbortSignal.timeout(90000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.contract_version !== "1") {
    throw Object.assign(new Error("تعذر على خادم Jon2 الأصلي معالجة الطلب."), {
      status: response.status === 401 ? 503 : 502
    });
  }
  if (typeof data.reply !== "string" || !data.reply.trim()) {
    throw Object.assign(new Error("لم يُرجع عقل Jon2 إجابة صالحة."), { status: 502 });
  }
  return data.reply.trim();
}

const server = http.createServer(async (req, res) => {
  const corsAllowed = applyCors(req, res);
  if (!corsAllowed) return send(res, 403, { error: "هذا المصدر غير مسموح له بالاتصال." });
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (url.pathname === "/api/health" && req.method === "GET") {
    const runtime = await inspectOriginalRuntime();
    const releaseApproved = releaseGate.isChatReleaseApproved();
    const chatReady = releaseApproved && runtime.api_ready && runtime.model_ready;
    return send(res, 200, {
      project: "Jon2 AI",
      status: "online",
      aiEngine: runtime.api_ready ? "connected" : "not_connected",
      model_ready: runtime.model_ready,
      chat_ready: chatReady,
      model_status: runtime.model_status,
      authentication: auth.configured() ? "configured_not_yet_security_reviewed" : "not_configured",
      chatReleaseApproved: releaseApproved,
      chatEnabled: chatReady,
      publicLaunchReady: false
    });
  }

  if (url.pathname === "/api/auth/verify" && req.method === "GET") {
    const token = url.searchParams.get("token") || "";
    if (token.length < 30 || token.length > 100) {
      return send(res, 400, { error: "رابط التأكيد غير صالح أو منتهي." });
    }
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"
    });
    return res.end(`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>تأكيد Jon2 AI</title><body style="font-family:Arial,sans-serif;padding:32px;max-width:520px;margin:auto"><h2>تأكيد بريدك الإلكتروني</h2><p>اضغط الزر لتأكيد حساب Jon2 AI.</p><button id="verify" style="padding:12px 20px;background:#6385ff;color:white;border:0;border-radius:10px">تأكيد البريد</button><p id="result" role="status"></p><script>const token=${JSON.stringify(token)};document.getElementById("verify").addEventListener("click",async()=>{const b=document.getElementById("verify"),o=document.getElementById("result");b.disabled=true;try{const r=await fetch("/api/auth/verify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token})});const d=await r.json();o.textContent=r.ok?"تم تأكيد بريدك الإلكتروني. يمكنك الآن العودة إلى موقع Jon2 AI وتسجيل الدخول.":(d.error||"تعذر تأكيد البريد.");}catch{o.textContent="تعذر الاتصال. حاول مرة أخرى.";}finally{b.disabled=false;}});</script></body></html>`);
  }

  if (url.pathname === "/api/auth/verify" && req.method === "POST") {
    try {
      const body = await readBody(req);
      await auth.verifyEmail(body.token || "");
      return send(res, 200, { verified: true, message: "تم تأكيد البريد الإلكتروني." });
    } catch (error) {
      return send(res, error.status || 503, { error: error.message || "تعذر تأكيد البريد." });
    }
  }

  if (url.pathname === "/api/auth/reset" && req.method === "GET") {
    const token = url.searchParams.get("token") || "";
    if (token.length < 30 || token.length > 100) return send(res, 400, { error: "رابط إعادة التعيين غير صالح." });
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"
    });
    return res.end(`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>إعادة تعيين Jon2 AI</title><body style="font-family:Arial,sans-serif;padding:32px;max-width:520px;margin:auto"><h2>إعادة تعيين كلمة المرور</h2><p>اكتب كلمة مرور جديدة من 12 حرفًا على الأقل.</p><input id="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" style="display:block;width:100%;padding:12px;margin:16px 0"><button id="reset" style="padding:12px 20px;background:#6385ff;color:white;border:0;border-radius:10px">حفظ كلمة المرور</button><p id="result" role="status"></p><script>const token=${JSON.stringify(token)};document.getElementById("reset").addEventListener("click",async()=>{const b=document.getElementById("reset"),o=document.getElementById("result"),p=document.getElementById("password").value;b.disabled=true;try{const r=await fetch("/api/auth/password-reset/confirm",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token,newPassword:p})});const d=await r.json();o.textContent=r.ok?d.message:(d.error||"تعذر تغيير كلمة المرور.");}catch{o.textContent="تعذر الاتصال. حاول مرة أخرى.";}finally{b.disabled=false;}});</script></body></html>`);
  }

  if (url.pathname === "/api/auth/password-reset/request" && req.method === "POST") {
    if (!allowRequest(req)) return send(res, 429, { error: "طلبات كثيرة. حاول بعد دقيقة." });
    try {
      const body = await readBody(req);
      const result = await auth.requestPasswordReset(body.email);
      return send(res, 202, result);
    } catch (error) {
      return send(res, error.status || 503, { error: error.status ? error.message : "تعذر تنفيذ الطلب." });
    }
  }

  if (url.pathname === "/api/auth/password-reset/confirm" && req.method === "POST") {
    if (!allowRequest(req)) return send(res, 429, { error: "طلبات كثيرة. حاول بعد دقيقة." });
    try {
      const body = await readBody(req);
      const result = await auth.completePasswordReset(body.token, body.newPassword);
      return send(res, 200, result);
    } catch (error) {
      return send(res, error.status || 503, { error: error.status ? error.message : "تعذر تغيير كلمة المرور." });
    }
  }

  if (url.pathname === "/api/auth/register" && req.method === "POST") {
    if (!allowRequest(req)) return send(res, 429, { error: "طلبات كثيرة. حاول بعد دقيقة." });
    try {
      const body = await readBody(req);
      const result = await auth.register(body.email, body.password);
      return send(res, 202, result);
    } catch (error) {
      return send(res, error.status || 503, { error: error.status ? error.message : "تعذر إنشاء الحساب الآن." });
    }
  }

  if (url.pathname === "/api/auth/resend-verification" && req.method === "POST") {
    if (!allowRequest(req)) return send(res, 429, { error: "طلبات كثيرة. حاول بعد دقيقة." });
    try {
      const body = await readBody(req);
      const result = await auth.resendVerification(body.email);
      return send(res, 202, result);
    } catch (error) {
      return send(res, error.status || 503, { error: error.status ? error.message : "تعذر إرسال رسالة التأكيد." });
    }
  }

  if (url.pathname === "/api/auth/login" && req.method === "POST") {
    if (!allowRequest(req)) return send(res, 429, { error: "طلبات كثيرة. حاول بعد دقيقة." });
    try {
      const body = await readBody(req);
      const result = await auth.login(body.email, body.password, res);
      return send(res, 200, result);
    } catch (error) {
      return send(res, error.status || 503, { error: error.status ? error.message : "تعذر تسجيل الدخول الآن." });
    }
  }

  if (url.pathname === "/api/auth/me" && req.method === "GET") {
    try {
      const result = await auth.rotateCsrf(req);
      return send(res, 200, result);
    } catch (error) {
      return send(res, error.status || 503, { error: error.message || "تعذر قراءة الجلسة." });
    }
  }

  if (url.pathname === "/api/youtube/connect" && req.method === "POST") {
    try {
      const session = await auth.currentSession(req);
      if (!session) return send(res, 401, { error: "سجّل الدخول أولًا." });
      await auth.requireCsrf(req, session);
      const result = youtubeConnections.beginConnect(req, res, session);
      return send(res, 200, result);
    } catch (error) {
      return send(res, error.status || 503, { error: error.message || "تعذر بدء ربط YouTube." });
    }
  }

  if (url.pathname === "/api/youtube/oauth/callback" && req.method === "GET") {
    try {
      const session = await auth.currentSession(req);
      if (!session) return send(res, 401, { error: "انتهت جلسة المستخدم. سجّل الدخول وابدأ ربط YouTube من جديد." });
      const result = await youtubeConnections.completeConnect(req, res, session, {
        code: url.searchParams.get("code") || "",
        state: url.searchParams.get("state") || "",
        error: url.searchParams.get("error") || ""
      });
      res.writeHead(302, { Location: "/video-studio.html?youtube=connected", "Cache-Control": "no-store" });
      return res.end();
    } catch (error) {
      youtubeConnections.clearOAuthCookie(res);
      return send(res, error.status || 502, { error: error.message || "تعذر إكمال ربط YouTube." });
    }
  }

  if (url.pathname === "/api/youtube/connections" && req.method === "GET") {
    try {
      const session = await auth.currentSession(req);
      if (!session) return send(res, 401, { error: "سجّل الدخول أولًا." });
      const connections = await youtubeConnections.listConnections(session.user_id);
      return send(res, 200, { connections });
    } catch (error) {
      return send(res, error.status || 503, { error: error.message || "تعذر قراءة القنوات المتصلة." });
    }
  }

  if (url.pathname.startsWith("/api/youtube/connections/") && req.method === "DELETE") {
    try {
      const session = await auth.currentSession(req);
      if (!session) return send(res, 401, { error: "سجّل الدخول أولًا." });
      await auth.requireCsrf(req, session);
      const connectionId = url.pathname.split("/").pop();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(connectionId)) {
        return send(res, 400, { error: "معرّف اتصال القناة غير صالح." });
      }
      const result = await youtubeConnections.disconnect(session.user_id, connectionId);
      return send(res, 200, result);
    } catch (error) {
      return send(res, error.status || 503, { error: error.message || "تعذر فصل قناة YouTube." });
    }
  }

  if (url.pathname === "/api/video/trends" && req.method === "POST") {
    try {
      const session = await auth.currentSession(req);
      if (!session) return send(res, 401, { error: "سجّل الدخول أولًا." });
      await auth.requireCsrf(req, session);
      const result = await collectTrendCandidates({ youtubeApiKey: process.env.YOUTUBE_DATA_API_KEY, youtube: { regionCode: "EG", maxResults: 25 } });
      const persistence = await videoRepository.saveTrendCandidates(session.user_id, result.candidates);
      return send(res, 200, { ...result, persistence });
    } catch (error) {
      return send(res, error.status || 502, { error: error.message || "تعذر جلب الترندات." });
    }
  }


  if (url.pathname === "/api/video/trends" && req.method === "GET") {
    try {
      const session = await auth.currentSession(req);
      if (!session) return send(res, 401, { error: "سجّل الدخول أولًا." });
      const candidates = await videoRepository.listTrendCandidates(session.user_id, Number(url.searchParams.get("limit")) || 50);
      return send(res, 200, { candidates });
    } catch (error) {
      return send(res, error.status || 503, { error: error.message || "تعذر قراءة سجل الترندات." });
    }
  }

  if (url.pathname === "/api/video/channel-profile" && req.method === "POST") {
    try {
      const session = await auth.currentSession(req);
      if (!session) return send(res, 401, { error: "سجّل الدخول أولًا." });
      await auth.requireCsrf(req, session);
      const body = await readBody(req);
      const profile = normalizeChannelProfile(body);
      const saved = await videoRepository.saveChannelProfile(session.user_id, {
        ...profile,
        connectionId: body.connectionId,
        brandVoice: typeof body.brandVoice === "string" ? body.brandVoice.slice(0, 500) : "",
        publishingCadence: typeof body.publishingCadence === "string" ? body.publishingCadence.slice(0, 80) : ""
      });
      return send(res, 201, { profile: saved });
    } catch (error) {
      return send(res, error.status || 400, { error: error.message || "تعذر حفظ ملف القناة." });
    }
  }

  if (url.pathname === "/api/video/projects" && req.method === "GET") {
    try {
      const session = await auth.currentSession(req);
      if (!session) return send(res, 401, { error: "سجّل الدخول أولًا." });
      const projects = await videoRepository.listVideoProjects(session.user_id);
      return send(res, 200, { projects });
    } catch (error) {
      return send(res, error.status || 503, { error: error.message || "تعذر قراءة مشاريع الفيديو." });
    }
  }

  if (url.pathname === "/api/video/projects" && req.method === "POST") {
    try {
      const session = await auth.currentSession(req);
      if (!session) return send(res, 401, { error: "سجّل الدخول أولًا." });
      await auth.requireCsrf(req, session);
      const body = await readBody(req);
      const brief = validateVideoBrief(body.brief);
      if (typeof body.idempotencyKey !== "string" || body.idempotencyKey.length < 16 || body.idempotencyKey.length > 128) {
        return send(res, 400, { error: "مفتاح منع التكرار غير صالح." });
      }
      const project = await videoRepository.createVideoProject(session.user_id, {
        title: typeof body.title === "string" && body.title.trim() ? body.title.trim().slice(0, 180) : brief.topic,
        brief,
        connectionId: typeof body.connectionId === "string" ? body.connectionId : null,
        idempotencyKey: body.idempotencyKey
      });
      return send(res, 201, { project, queued: true });
    } catch (error) {
      return send(res, error.status || 400, { error: error.message || "تعذر إنشاء مشروع الفيديو." });
    }
  }

  if (url.pathname === "/api/video/script" && req.method === "POST") {
    try {
      const session = await auth.currentSession(req);
      if (!session) return send(res, 401, { error: "سجّل الدخول أولًا." });
      await auth.requireCsrf(req, session);
      const releaseApproved = releaseGate.isChatReleaseApproved();
      const runtime = await inspectOriginalRuntime();
      if (!releaseApproved || !runtime.api_ready || !runtime.model_ready) {
        return send(res, 503, { error: "محرك Jon2 الأصلي لم يجتز بوابة الجاهزية والإصدار. لم يتم استخدام نموذج بديل.", code: "JON2_ORIGINAL_RUNTIME_NOT_READY" });
      }
      const body = await readBody(req);
      const result = await generateVideoPackage(prompt => askModel(prompt, [], null), {
        brief: body.brief,
        sources: body.sources
      });
      return send(res, 200, result);
    } catch (error) {
      return send(res, error.status || 502, { error: error.message || "تعذر إنشاء سكريبت الفيديو بعقل Jon2 الأصلي." });
    }
  }

  if (url.pathname === "/api/auth/logout" && req.method === "POST") {
    try {
      const result = await auth.logout(req, res);
      return send(res, 200, result);
    } catch (error) {
      return send(res, error.status || 503, { error: error.message || "تعذر إنهاء الجلسة." });
    }
  }

  if (url.pathname === "/api/chat" && req.method === "POST") {
    const releaseBlock = releaseGate.getChatReleaseBlock();
    if (releaseBlock) return send(res, releaseBlock.status, releaseBlock.body);

    try {
      const session = await auth.currentSession(req);
      if (!session) return send(res, 401, { error: "سجّل الدخول لاستخدام أدوات Jon2 AI." });
      await auth.requireCsrf(req, session);
    } catch (error) {
      return send(res, error.status || 503, { error: error.message || "تعذر التحقق من الجلسة." });
    }
    if (!allowRequest(req)) {
      return send(res, 429, { error: "طلبات كثيرة خلال وقت قصير. حاول بعد دقيقة." });
    }

    let body;
    try {
      body = await readBody(req);
    } catch (error) {
      return send(res, error.status || 400, { error: error.message || "تعذر قراءة الطلب." });
    }

    if (typeof body.message !== "string" || !body.message.trim()) {
      return send(res, 400, { error: "اكتب رسالتك أولًا." });
    }
    if (body.message.length > 4000) {
      return send(res, 413, { error: "الرسالة طويلة جدًا؛ الحد الأقصى 4000 حرف." });
    }
    const history = body.history === undefined ? [] : body.history;
    if (!Array.isArray(history) || history.length > 8 || history.some(item =>
      !item || !["user", "assistant"].includes(item.role) ||
      typeof item.content !== "string" || !item.content.trim() || item.content.length > 2000
    )) {
      return send(res, 400, { error: "سجل المحادثة غير صالح أو يتجاوز الحد المسموح." });
    }
    const safeHistory = history.map(item => ({
      role: item.role,
      content: item.content.trim()
    }));

    try {
      const reply = await askModel(body.message.trim(), safeHistory, body.session_id || null);
      return send(res, 200, { project: "Jon2 AI", reply, response_mode: "jon2_original_model_only" });
    } catch (error) {
      const status = error.status || 502;
      const reference = crypto.randomUUID();
      console.error("Jon2 AI model failure", { reference, message: error.message });
      return send(res, status, {
        error: status === 503 ? error.message : "تعذر إكمال الطلب الآن.",
        reference
      });
    }
  }

  if (req.method === "GET" && ["/", "/index.html", "/video-studio.html"].includes(url.pathname)) {
    try {
      const fileName = url.pathname === "/video-studio.html" ? "video-studio.html" : "index.html";
      const filePath = path.resolve(__dirname, "..", fileName);
      const html = await fs.readFile(filePath, "utf8");
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "strict-origin-when-cross-origin"
      });
      return res.end(html);
    } catch {
      return send(res, 404, { error: "ملف الواجهة غير متاح على هذا الخادم." });
    }
  }

  return send(res, 404, { error: "المسار المطلوب غير موجود." });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Jon2 AI API gateway listening on port ${PORT}`);
});
