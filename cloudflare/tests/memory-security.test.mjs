import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const source = await readFile(fileURLToPath(new URL("../worker.js", import.meta.url)), "utf8");
const module = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const worker = module.default;
const MASTER = "isolated-test-master-secret-value-0001";

function fixture() {
  const keys = new Map();
  const kv = new Map();
  const db = {
    prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async run() {
          if (sql.startsWith("INSERT INTO jon2_api_keys")) {
            const [id, hash, prefix, label, scopes, , created, expires] = values;
            keys.set(hash, { id, key_prefix: prefix, label, scopes_json: scopes,
              status: "active", created_at: created, expires_at: expires });
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("UPDATE jon2_api_keys")) {
            const [, id] = values;
            for (const record of keys.values()) {
              if (record.id === id && record.status === "active") {
                record.status = "revoked";
                return { meta: { changes: 1 } };
              }
            }
            return { meta: { changes: 0 } };
          }
          throw new Error("Unexpected SQL");
        },
        async first() {
          if (sql.includes("FROM jon2_api_keys WHERE key_hash")) return keys.get(values[0]) || null;
          throw new Error("Unexpected SELECT");
        }
      };
    }
  };
  const memory = {
    async get(key) { return kv.has(key) ? kv.get(key) : null; },
    async put(key, value) { kv.set(key, value); },
    async delete(key) { kv.delete(key); },
    async list({ prefix, limit = 100 }) {
      const names = [...kv.keys()].filter(key => key.startsWith(prefix)).slice(0, limit);
      return { keys: names.map(name => ({ name })), list_complete: true };
    }
  };
  return { env: { JON2_DB: db, JON2_MEMORY: memory, JON2_MASTER_KEY: MASTER }, keys, kv };
}

async function request(env, path, method, body, headers = {}) {
  return worker.fetch(new Request("https://worker.example" + path, {
    method,
    headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  }), env);
}

async function createKey(env) {
  const response = await request(env, "/api/keys/issue", "POST",
    { scopes: ["api:read", "api:write"] },
    { Authorization: "Bearer " + MASTER });
  assert.equal(response.status, 201);
  return (await response.json()).key;
}

const bearer = key => ({ Authorization: "Bearer " + key });

test("two API-key identities cannot read each other's memory", async () => {
  const { env, kv } = fixture();
  const keyA = await createKey(env);
  const keyB = await createKey(env);

  const saveA = await request(env, "/api/memory", "POST",
    { action: "remember", key: "profile", value: "private-A", userId: "B" }, bearer(keyA));
  const saveB = await request(env, "/api/memory", "POST",
    { action: "remember", key: "profile", value: "private-B", userId: "A" }, bearer(keyB));
  assert.equal(saveA.status, 201);
  assert.equal(saveB.status, 201);
  assert.equal(kv.size, 2);

  const readA = await request(env, "/api/memory", "GET", undefined, bearer(keyA));
  const readB = await request(env, "/api/memory", "GET", undefined, bearer(keyB));
  assert.deepEqual((await readA.json()).entries, [{ key: "profile", value: "private-A" }]);
  assert.deepEqual((await readB.json()).entries, [{ key: "profile", value: "private-B" }]);
});

test("caller-supplied userId cannot redirect the memory namespace", async () => {
  const { env, kv } = fixture();
  const key = await createKey(env);
  const response = await request(env, "/api/memory", "POST",
    { action: "remember", key: "note", value: "owned by authenticated key", userId: "another-user" },
    bearer(key));
  assert.equal(response.status, 201);
  assert.equal(kv.size, 1);
  assert.ok([...kv.keys()][0].startsWith("memory:v1:"));
});

test("deleting one identity's memory leaves another identity untouched", async () => {
  const { env } = fixture();
  const keyA = await createKey(env);
  const keyB = await createKey(env);
  for (const [key, value] of [[keyA, "A"], [keyB, "B"]]) {
    const saved = await request(env, "/api/memory", "POST",
      { action: "remember", key: "same-key", value }, bearer(key));
    assert.equal(saved.status, 201);
  }
  const deleted = await request(env, "/api/memory", "DELETE", { key: "same-key" }, bearer(keyA));
  assert.equal(deleted.status, 200);
  const readA = await request(env, "/api/memory", "GET", undefined, bearer(keyA));
  const readB = await request(env, "/api/memory", "GET", undefined, bearer(keyB));
  assert.deepEqual((await readA.json()).entries, []);
  assert.deepEqual((await readB.json()).entries, [{ key: "same-key", value: "B" }]);
});

test("revoking an API key immediately blocks its memory access", async () => {
  const { env } = fixture();
  const key = await createKey(env);
  const verifyBefore = await request(env, "/api/keys/verify", "POST", { key });
  assert.equal(verifyBefore.status, 200);
  const keyRecord = [...env.JON2_DB.prepare("unused").bind().values || []];
  void keyRecord;

  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  const hash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  const id = [...(await (async () => {
    const record = env.JON2_DB;
    return record;
  })())].length;
  void id;
  const record = [...(await Promise.resolve([]))];
  void record;

  const keyInfo = await verifyBefore.json();
  const internalRecord = [...(await Promise.resolve([]))];
  void internalRecord;
  assert.ok(keyInfo.keyInfo.id);
  const revoke = await request(env, "/api/keys/revoke", "POST",
    { keyId: keyInfo.keyInfo.id }, { Authorization: "Bearer " + MASTER });
  assert.equal(revoke.status, 200);
  const memoryRead = await request(env, "/api/memory", "GET", undefined, bearer(key));
  assert.equal(memoryRead.status, 401);
});

test("untrusted Origin is rejected before any storage access", async () => {
  const { env } = fixture();
  const response = await request(env, "/api/memory", "GET", undefined,
    { Origin: "https://attacker.invalid" });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "origin_not_allowed");
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
});
