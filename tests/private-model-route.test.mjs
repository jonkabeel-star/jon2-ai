import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const route=await readFile(new URL("../functions/api/private-model/[asset].js",import.meta.url),"utf8");
const auth=await readFile(new URL("../functions/api/private-model/_auth.js",import.meta.url),"utf8");
const login=await readFile(new URL("../functions/api/private-model/login.js",import.meta.url),"utf8");
const docs=await readFile(new URL("../docs/JON2_PRIVATE_SAFARI_DELIVERY.md",import.meta.url),"utf8");
const page=await readFile(new URL("../index.html",import.meta.url),"utf8");
const migration=await readFile(new URL("../cloudflare/migrations/0002_owner_login_rate_limits.sql",import.meta.url),"utf8");

test("private model route requires signed owner session and pins original checkpoint",()=>{
 assert.match(route,/edf96971187f93642f36282e270c2d2f3a6db39565b30d7898e856a49e0eaec2/);
 assert.match(route,/validateOwnerSession\\(request, env\\)/);
 assert.doesNotMatch(route,/Cf-Access-Jwt-Assertion|CF_ACCESS_AUD|CF_ACCESS_TEAM_DOMAIN/);
});
test("owner authentication uses HMAC signed expiring HttpOnly secure strict cookie",()=>{
 assert.match(auth,/HMAC/);assert.match(auth,/HttpOnly; Secure; SameSite=Strict/);
 assert.match(auth,/SESSION_SECONDS=8\\*60\\*60/);assert.match(auth,/JON2_OWNER_PASSWORD/);
 assert.match(auth,/JON2_SESSION_SECRET/);assert.match(auth,/hasValidOrigin/);
 assert.match(login,/onRequestPost/);
});
test("owner login has durable D1 rate limiting and fails closed when unavailable",()=>{
 assert.match(auth,/LOGIN_MAX_ATTEMPTS=5/);assert.match(auth,/LOGIN_WINDOW_MS=15\\*60\\*1000/);
 assert.match(auth,/CF-Connecting-IP/);assert.match(auth,/JON2_DB/);
 assert.match(auth,/jon2_owner_login_rate_limits/);assert.match(auth,/Retry-After/);
 assert.match(auth,/Secure login protection is unavailable/);assert.match(auth,/status:429|json\\(429/);
 assert.match(auth,/HMAC/);assert.match(migration,/bucket_key TEXT PRIMARY KEY/);
 assert.match(migration,/attempts INTEGER NOT NULL CHECK/);assert.match(migration,/expires_at/);
 assert.doesNotMatch(auth,/console\\.(log|error).*ip/i);
});
test("private model route restricts assets and verifies bundle integrity",()=>{
 assert.match(route,/asset !== "manifest\\.json" && asset !== "weights\\.bin"/);
 assert.match(route,/JON2_SAFARI_WEIGHTS_SHA256/);assert.match(route,/JON2_SAFARI_WEIGHTS_BYTES/);
 assert.match(route,/await sha256Hex\\(bytes\\) !== expectedWeightsHash/);
 assert.match(route,/Cache-Control": "private, no-store"/);assert.match(route,/redirect: "error"/);
});
test("Safari UI authenticates before private bundle fetch",()=>{
 assert.match(page,/jon2OwnerLogin/);assert.match(page,/api\\/private-model\\/session/);
 assert.match(page,/api\\/private-model\\/login/);assert.match(page,/credentials: "include"/);
 assert.match(page,/cache: "no-store"/);assert.match(page,/manifest\\?\\.checkpoint\\?\\.sha256 !== CHECKPOINT_SHA256/);
 assert.match(page,/manifest\\?\\.weights_sha256 !== WEIGHTS_SHA256/);
 assert.match(page,/await saveJon2Bundle\\(saved\\)/);assert.match(page,/new Jon2SafariClient\\(\\)/);
});
test("documentation requires Preview-only secrets and states verification limits",()=>{
 assert.match(docs,/JON2_OWNER_PASSWORD/);assert.match(docs,/JON2_SESSION_SECRET/);
 assert.match(docs,/have not been configured/);assert.match(docs,/No production deployment/);
 assert.match(docs,/D1 migration/);assert.match(docs,/15 minutes/);
});
