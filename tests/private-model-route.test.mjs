import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { consumeLoginAttempt } from "../functions/api/private-model/_auth.js";

const route=await readFile(new URL("../functions/api/private-model/[asset].js",import.meta.url),"utf8");
const auth=await readFile(new URL("../functions/api/private-model/_auth.js",import.meta.url),"utf8");
const login=await readFile(new URL("../functions/api/private-model/login.js",import.meta.url),"utf8");
const docs=await readFile(new URL("../docs/JON2_PRIVATE_SAFARI_DELIVERY.md",import.meta.url),"utf8");
const page=await readFile(new URL("../index.html",import.meta.url),"utf8");

test("private model route requires signed owner session and pins original checkpoint",()=>{
 assert.ok(route.includes("edf96971187f93642f36282e270c2d2f3a6db39565b30d7898e856a49e0eaec2"));
 assert.ok(route.includes("validateOwnerSession(request, env)"));
 assert.doesNotMatch(route,/Cf-Access-Jwt-Assertion|CF_ACCESS_AUD|CF_ACCESS_TEAM_DOMAIN/);
});
test("owner authentication uses HMAC signed expiring HttpOnly secure strict cookie",()=>{
 assert.ok(auth.includes("HMAC"));assert.ok(auth.includes("HttpOnly; Secure; SameSite=Strict"));
 assert.ok(auth.includes("SESSION_SECONDS=8*60*60"));assert.ok(auth.includes("JON2_OWNER_PASSWORD"));
 assert.ok(auth.includes("JON2_SESSION_SECRET"));assert.ok(auth.includes("hasValidOrigin"));
 assert.ok(auth.includes(String.raw`replace(/\+/g,"-").replace(/\//g,"_")`));
 assert.ok(login.includes("onRequestPost"));
});
test("login throttling uses the existing KV binding without a D1 migration",()=>{
 assert.ok(auth.includes("env.JON2_MEMORY"));
 assert.ok(auth.includes("LOGIN_MAX_ATTEMPTS=5"));
 assert.ok(auth.includes("LOGIN_WINDOW_SECONDS=15*60"));
 assert.ok(auth.includes("CF-Connecting-IP"));
 assert.ok(auth.includes("jon2:owner-login:rate:"));
 assert.doesNotMatch(auth,/JON2_LOGIN_LIMITS|jon2_owner_login_rate_limits/);
 assert.ok(docs.includes("not atomic")&&docs.includes("best-effort"));
 assert.ok(docs.includes("does not create a database"));
});
test("KV limiter fails closed when binding or IP header is missing",async()=>{
 const request=new Request("https://example.test/api/private-model/login",{method:"POST",headers:{"CF-Connecting-IP":"192.0.2.1"}});
 await assert.rejects(()=>consumeLoginAttempt(request,{JON2_SESSION_SECRET:"x".repeat(32)}));
 await assert.rejects(()=>consumeLoginAttempt(new Request(request.url,{method:"POST"}),{JON2_SESSION_SECRET:"x".repeat(32),JON2_MEMORY:{get:async()=>null,put:async()=>{}}}));
});
test("KV limiter increments and rejects attempts beyond five",async()=>{
 const store=new Map();
 const kv={get:async k=>store.get(k)??null,put:async(k,v)=>store.set(k,v)};
 const request=new Request("https://example.test/api/private-model/login",{method:"POST",headers:{"CF-Connecting-IP":"192.0.2.8"}});
 const env={JON2_SESSION_SECRET:"s".repeat(32),JON2_MEMORY:kv};
 const results=[];
 for(let i=0;i<6;i++)results.push(await consumeLoginAttempt(request,env));
 assert.equal(results.filter(x=>x.allowed).length,5);
 assert.equal(results[5].allowed,false);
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
test("documentation states Preview-only configuration and verification limits",()=>{
 assert.ok(docs.includes("JON2_OWNER_PASSWORD"));assert.ok(docs.includes("JON2_SESSION_SECRET"));
 assert.ok(docs.includes("not been tested"));assert.ok(docs.includes("No production deployment"));
 assert.ok(docs.includes("JON2_MEMORY"));assert.ok(docs.includes("require a D1 migration"));
});
