import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loginLimitsDb } from "../functions/api/private-model/_auth.js";

const route=await readFile(new URL("../functions/api/private-model/[asset].js",import.meta.url),"utf8");
const auth=await readFile(new URL("../functions/api/private-model/_auth.js",import.meta.url),"utf8");
const login=await readFile(new URL("../functions/api/private-model/login.js",import.meta.url),"utf8");
const docs=await readFile(new URL("../docs/JON2_PRIVATE_SAFARI_DELIVERY.md",import.meta.url),"utf8");
const page=await readFile(new URL("../index.html",import.meta.url),"utf8");
const migration=await readFile(new URL("../cloudflare/migrations/0002_owner_login_rate_limits.sql",import.meta.url),"utf8");

test("private model route requires signed owner session and pins original checkpoint",()=>{
 assert.ok(route.includes("edf96971187f93642f36282e270c2d2f3a6db39565b30d7898e856a49e0eaec2"));
 assert.ok(route.includes("validateOwnerSession(request, env)"));
 assert.doesNotMatch(route,/Cf-Access-Jwt-Assertion|CF_ACCESS_AUD|CF_ACCESS_TEAM_DOMAIN/);
});
test("owner authentication uses HMAC signed expiring HttpOnly secure strict cookie",()=>{
 assert.ok(auth.includes("HMAC"));assert.ok(auth.includes("HttpOnly; Secure; SameSite=Strict"));
 assert.ok(auth.includes("SESSION_SECONDS=8*60*60"));assert.ok(auth.includes("JON2_OWNER_PASSWORD"));
 assert.ok(auth.includes("JON2_SESSION_SECRET"));assert.ok(auth.includes("hasValidOrigin"));
 assert.ok(auth.includes(String.raw`replace(/\+/g,"-").replace(/\//g,"_")`),"base64url encoding must replace plus and slash characters");
 assert.ok(login.includes("onRequestPost"));
});
test("Preview binding takes precedence over the existing binding", () => {
  const previewDb = { name: "preview-db" };
  const productionDb = { name: "production-db" };

  assert.equal(
    loginLimitsDb({
      JON2_LOGIN_LIMITS_PREVIEW: previewDb,
      JON2_LOGIN_LIMITS: productionDb
    }),
    previewDb
  );
});

test("Production keeps using the existing binding", () => {
  const productionDb = { name: "production-db" };

  assert.equal(
    loginLimitsDb({
      JON2_LOGIN_LIMITS: productionDb
    }),
    productionDb
  );
});

test("owner login has durable D1 rate limiting and fails closed when unavailable",()=>{
 assert.ok(auth.includes("LOGIN_MAX_ATTEMPTS=5"));assert.ok(auth.includes("LOGIN_WINDOW_MS=15*60*1000"));
 assert.ok(auth.includes("CF-Connecting-IP"));assert.ok(auth.includes("JON2_LOGIN_LIMITS"));
 assert.ok(auth.includes("jon2_owner_login_rate_limits"));assert.ok(auth.includes("Retry-After"));
 assert.ok(auth.includes("Secure login protection is unavailable"));assert.ok(auth.includes("json(429"));
 assert.ok(migration.includes("bucket_key TEXT PRIMARY KEY"));
 assert.ok(migration.includes("attempts INTEGER NOT NULL CHECK"));assert.ok(migration.includes("expires_at"));
 assert.doesNotMatch(auth,/console\.(log|error).*ip/i);
});
test("private model route restricts assets and verifies bundle integrity",()=>{
 assert.ok(route.includes('asset !== "manifest.json" && asset !== "weights.bin"'));
 assert.ok(route.includes("JON2_SAFARI_WEIGHTS_SHA256"));assert.ok(route.includes("JON2_SAFARI_WEIGHTS_BYTES"));
 assert.ok(route.includes("await sha256Hex(bytes) !== expectedWeightsHash"));
 assert.ok(route.includes('Cache-Control": "private, no-store"'));assert.ok(route.includes('redirect: "error"'));
});
test("Safari UI authenticates before private bundle fetch",()=>{
 assert.ok(page.includes("jon2OwnerLogin"));assert.ok(page.includes("api/private-model/session"));
 assert.ok(page.includes("api/private-model/login"));assert.ok(page.includes('credentials: "include"'));
 assert.ok(page.includes('cache: "no-store"'));assert.ok(page.includes("manifest?.checkpoint?.sha256 !== CHECKPOINT_SHA256"));
 assert.ok(page.includes("manifest?.weights_sha256 !== WEIGHTS_SHA256"));
 assert.ok(page.includes("await saveJon2Bundle(saved)"));assert.ok(page.includes("new Jon2SafariClient()"));
});
test("documentation requires Preview-only secrets and states verification limits",()=>{
 assert.ok(docs.includes("JON2_OWNER_PASSWORD"));assert.ok(docs.includes("JON2_SESSION_SECRET"));
 assert.ok(docs.includes("have not been configured"));assert.ok(docs.includes("No production deployment"));
 assert.ok(docs.includes("0002_owner_login_rate_limits.sql"));assert.ok(docs.includes("15-minute"));
});
