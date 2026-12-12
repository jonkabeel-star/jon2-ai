import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const source = await readFile(fileURLToPath(new URL("../worker.js", import.meta.url)), "utf8");
const workerModule = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const worker = workerModule.default;

function request(env) {
  return worker.fetch(new Request("https://preview.jon2-ai.pages.dev/api/health/storage"), env);
}

test("storage health reports ready when D1 and KV read checks succeed", async () => {
  let kvReads = 0;
  const env = {
    JON2_DB: {
      prepare(sql) {
        assert.equal(sql, "SELECT 1 AS ok");
        return { first: async () => ({ ok: 1 }) };
      },
    },
    JON2_MEMORY: {
      async get(key) {
        kvReads += 1;
        assert.equal(key, "__jon2_binding_probe__");
        return null;
      },
    },
  };
  const response = await request(env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    project: "Jon2 Cloud",
    status: "ready",
    d1_ready: true,
    kv_ready: true,
    diagnostic: "read_only_binding_check",
  });
  assert.equal(kvReads, 1);
});

test("storage health fails closed when D1 is missing", async () => {
  const env = {
    JON2_MEMORY: { async get() { return null; } },
  };
  const response = await request(env);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.d1_ready, false);
  assert.equal(body.kv_ready, true);
  assert.equal(body.status, "degraded");
});

test("storage health fails closed when KV is missing", async () => {
  const env = {
    JON2_DB: { prepare() { return { first: async () => ({ ok: 1 }) }; } },
  };
  const response = await request(env);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.d1_ready, true);
  assert.equal(body.kv_ready, false);
  assert.equal(body.status, "degraded");
});

test("storage health reports unavailable bindings without exposing exception details", async () => {
  const env = {
    JON2_DB: { prepare() { throw new Error("private database detail"); } },
    JON2_MEMORY: { async get() { throw new Error("private KV detail"); } },
  };
  const response = await request(env);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.d1_ready, false);
  assert.equal(body.kv_ready, false);
  assert.equal(JSON.stringify(body).includes("private"), false);
});
