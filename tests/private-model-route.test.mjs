import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const route = await readFile(new URL("../functions/api/private-model/[asset].js", import.meta.url), "utf8");
const docs = await readFile(new URL("../docs/JON2_PRIVATE_SAFARI_DELIVERY.md", import.meta.url), "utf8");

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

test("documentation keeps setup Preview-only and blocks premature Safari integration", () => {
  assert.match(docs, /Preview only/);
  assert.match(docs, /client auto-download and IndexedDB integration are a separate step/);
  assert.match(docs, /No production deployment/);
});
