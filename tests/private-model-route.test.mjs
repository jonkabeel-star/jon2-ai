import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const route = await readFile(new URL("../functions/api/private-model/[asset].js", import.meta.url), "utf8");
const docs = await readFile(new URL("../docs/JON2_PRIVATE_SAFARI_DELIVERY.md", import.meta.url), "utf8");
const page = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("private bundle route pins original checkpoint and verifies Access JWT", () => {
  assert.match(route, /edf96971187f93642f36282e270c2d2f3a6db39565b30d7898e856a49e0eaec2/);
  assert.match(route, /Cf-Access-Jwt-Assertion/);
  assert.match(route, /RSASSA-PKCS1-v1_5/);
  assert.match(route, /claims\.iss !== issuer/);
  assert.match(route, /audiences\.includes\(env\.CF_ACCESS_AUD\)/);
  assert.match(route, /claims\.email\.trim\(\)\.toLowerCase\(\)/);
});

test("private bundle route restricts assets and fails closed on integrity errors", () => {
  assert.match(route, /asset !== "manifest\.json" && asset !== "weights\.bin"/);
  assert.match(route, /JON2_SAFARI_WEIGHTS_SHA256/);
  assert.match(route, /JON2_SAFARI_WEIGHTS_BYTES/);
  assert.match(route, /await sha256Hex\(bytes\) !== expectedWeightsHash/);
  assert.match(route, /Cache-Control": "private, no-store"/);
  assert.match(route, /redirect: "error"/);
});

test("documentation records Preview-only setup and the unverified live integration", () => {
  assert.match(docs, /Preview only/);
  assert.match(docs, /Preview page contains the auto-download and IndexedDB integration/);
  assert.match(docs, /have not been configured or tested/);
  assert.match(docs, /No production deployment/);
});

test("Safari client downloads the private bundle only through same-origin authenticated no-store requests", () => {
  assert.match(page, /\.\/api\/private-model\/manifest\.json/);
  assert.match(page, /\.\/api\/private-model\/weights\.bin/);
  assert.match(page, /credentials: "include"/);
  assert.match(page, /cache: "no-store"/);
  assert.match(page, /manifest\?\.checkpoint\?\.sha256 !== CHECKPOINT_SHA256/);
  assert.match(page, /manifest\?\.weights_sha256 !== WEIGHTS_SHA256/);
  assert.match(page, /weightsBuffer\.byteLength !== manifest\.byte_length/);
  assert.match(page, /await saveJon2Bundle\(saved\)/);
  assert.match(page, /new Jon2SafariClient\(\)/);
});

test("Safari client auto-downloads without a file picker and loads verified weights before activation", () => {
  const restoreFlow = page.slice(page.indexOf("async function restoreJon2Model()"), page.indexOf("restoreJon2Model();"));
  assert.ok(restoreFlow.length > 0, "Safari restore flow must be present");
  assert.doesNotMatch(restoreFlow, /<input[^>]+type=["']file["']/i);
  assert.match(page, /const downloadedClient = await startJon2Client\\(new Blob\\(\\[manifestText\\]\\),new Blob\\(\\[weightsBuffer\\]\\)\\)/);
  assert.ok(page.indexOf("await saveJon2Bundle(saved)") < page.indexOf("activateJon2Client(downloadedClient)"));
  assert.match(page, /catch \(storageError\) \{\s*downloadedClient\.close\(\);\s*throw storageError;/);
});
