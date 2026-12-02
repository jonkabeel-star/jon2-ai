import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

globalThis.crypto ??= webcrypto;

const source = await readFile(new URL("../cloudflare/worker.js", import.meta.url), "utf8");
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const { default: worker } = await import(moduleUrl);

async function call(path, init = {}) {
  return worker.fetch(new Request(`https://jon2-worker.test${path}`, init));
}

describe("local-only Jon2 edge gateway", () => {
  it("reports gateway liveness without claiming model readiness", async () => {
    const response = await call("/api/health");
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.api_ready, true);
    assert.equal(body.model_ready, false);
    assert.equal(body.chat_ready, false);
    assert.equal(body.model_status, "original_model_runtime_not_connected");
  });

  it("refuses chat without contacting any remote runtime", async () => {
    const originalFetch = globalThis.fetch;
    let networkCalls = 0;
    globalThis.fetch = async () => {
      networkCalls += 1;
      throw new Error("Network must not be used");
    };
    try {
      const response = await call("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "مرحبا" }),
      });
      const body = await response.json();
      assert.equal(response.status, 503);
      assert.equal(body.error, "local_model_not_loaded");
      assert.equal(body.chat_ready, false);
      assert.equal(body.message, "عقل Jon2 غير جاهز للرد");
      assert.equal(networkCalls, 0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("allows the published GitHub Pages origin", async () => {
    const response = await call("/api/health", {
      headers: { Origin: "https://jonkabeel-star.github.io" },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://jonkabeel-star.github.io");
  });

  it("rejects unapproved browser origins", async () => {
    const response = await call("/api/health", {
      headers: { Origin: "https://untrusted.example" },
    });
    const body = await response.json();
    assert.equal(response.status, 403);
    assert.equal(body.error, "origin_not_allowed");
  });

  it("supports CORS preflight", async () => {
    const response = await call("/api/chat", {
      method: "OPTIONS",
      headers: { Origin: "https://jonkabeel-star.github.io" },
    });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("Access-Control-Allow-Methods"), "GET, POST, DELETE, OPTIONS");
  });
});


describe("Jon2 KV memory API", () => {
  it("rejects memory reads without an API key", async () => {
    const response = await call("/api/memory");
    const body = await response.json();
    assert.equal(response.status, 401);
    assert.equal(body.error, "unauthorized_or_insufficient_scope");
  });

  it("rejects memory writes without an API key", async () => {
    const response = await call("/api/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remember", key: "language", value: "Egyptian Arabic" }),
    });
    const body = await response.json();
    assert.equal(response.status, 401);
    assert.equal(body.error, "unauthorized_or_insufficient_scope");
  });

  it("rejects memory deletes without an API key", async () => {
    const response = await call("/api/memory", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: "language" }),
    });
    const body = await response.json();
    assert.equal(response.status, 401);
    assert.equal(body.error, "unauthorized_or_insufficient_scope");
  });
});


async function digestKey(key) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
}

function memoryHarness() {
  const keyA = "jon2_live_" + "A".repeat(48);
  const keyB = "jon2_live_" + "B".repeat(48);
  const records = new Map();
  const values = new Map();
  const addRecord = async (key, id, scopes = ["api:read", "api:write"]) => {
    records.set(await digestKey(key), {
      id,
      scopes_json: JSON.stringify(scopes),
      status: "active",
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    });
  };
  const db = {
    prepare() {
      return {
        bind(hash) {
          return { first: async () => records.get(hash) || null };
        },
      };
    },
  };
  const kv = {
    async get(key) { return values.has(key) ? values.get(key) : null; },
    async put(key, value) { values.set(key, value); },
    async delete(key) { values.delete(key); },
    async list({ prefix, limit }) {
      const keys = [...values.keys()].filter(key => key.startsWith(prefix)).slice(0, limit);
      return { keys: keys.map(name => ({ name })), list_complete: true };
    },
  };
  return {
    keyA, keyB, values,
    env: { JON2_DB: db, JON2_MEMORY: kv },
    addRecord,
    request(key, method = "GET", body) {
      return call("/api/memory", {
        method,
        headers: {
          Authorization: `Bearer ${key}`,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    },
  };
}

describe("Jon2 KV memory API with isolated test stores", () => {
  it("saves only after an explicit remember action and reads the saved entry", async () => {
    const h = memoryHarness();
    await h.addRecord(h.keyA, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    const saved = await worker.fetch(new Request("https://jon2-worker.test/api/memory", {
      method: "POST",
      headers: { Authorization: `Bearer ${h.keyA}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remember", key: "language", value: "Egyptian Arabic" }),
    }), h.env);
    assert.equal(saved.status, 201);
    assert.equal((await saved.json()).saved, true);
    const read = await worker.fetch(new Request("https://jon2-worker.test/api/memory", {
      headers: { Authorization: `Bearer ${h.keyA}` },
    }), h.env);
    assert.equal(read.status, 200);
    assert.deepEqual((await read.json()).entries, [{ key: "language", value: "Egyptian Arabic" }]);
  });

  it("isolates one API key's memory from another API key", async () => {
    const h = memoryHarness();
    await h.addRecord(h.keyA, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    await h.addRecord(h.keyB, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    const write = await worker.fetch(new Request("https://jon2-worker.test/api/memory", {
      method: "POST",
      headers: { Authorization: `Bearer ${h.keyA}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remember", key: "private-note", value: "belongs to A" }),
    }), h.env);
    assert.equal(write.status, 201);
    const readB = await worker.fetch(new Request("https://jon2-worker.test/api/memory", {
      headers: { Authorization: `Bearer ${h.keyB}` },
    }), h.env);
    assert.equal(readB.status, 200);
    assert.deepEqual((await readB.json()).entries, []);
  });

  it("rejects a write that does not explicitly request remember", async () => {
    const h = memoryHarness();
    await h.addRecord(h.keyA, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    const response = await worker.fetch(new Request("https://jon2-worker.test/api/memory", {
      method: "POST",
      headers: { Authorization: `Bearer ${h.keyA}`, "Content-Type": "application/json" },
      body: JSON.stringify({ key: "language", value: "Egyptian Arabic" }),
    }), h.env);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "invalid_memory_entry");
    assert.equal(h.values.size, 0);
  });

  it("requires write scope for mutation and read scope for listing", async () => {
    const h = memoryHarness();
    await h.addRecord(h.keyA, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", ["api:read"]);
    const write = await worker.fetch(new Request("https://jon2-worker.test/api/memory", {
      method: "POST",
      headers: { Authorization: `Bearer ${h.keyA}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remember", key: "language", value: "Egyptian Arabic" }),
    }), h.env);
    assert.equal(write.status, 401);
    const read = await worker.fetch(new Request("https://jon2-worker.test/api/memory", {
      headers: { Authorization: `Bearer ${h.keyA}` },
    }), h.env);
    assert.equal(read.status, 200);
  });

  it("deletes only the authenticated owner's memory key", async () => {
    const h = memoryHarness();
    await h.addRecord(h.keyA, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    await h.addRecord(h.keyB, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    h.values.set("memory:v1:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb:language", "belongs to B");
    const put = await worker.fetch(new Request("https://jon2-worker.test/api/memory", {
      method: "POST",
      headers: { Authorization: `Bearer ${h.keyA}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remember", key: "language", value: "Egyptian Arabic" }),
    }), h.env);
    assert.equal(put.status, 201);
    const del = await worker.fetch(new Request("https://jon2-worker.test/api/memory", {
      method: "DELETE",
      headers: { Authorization: `Bearer ${h.keyA}`, "Content-Type": "application/json" },
      body: JSON.stringify({ key: "language" }),
    }), h.env);
    assert.equal(del.status, 200);
    assert.equal(h.values.size, 1);
    assert.equal(h.values.get("memory:v1:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb:language"), "belongs to B");
  });

  it("rejects invalid memory keys and empty or oversized values", async () => {
    const h = memoryHarness();
    await h.addRecord(h.keyA, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    const invalidKey = await worker.fetch(new Request("https://jon2-worker.test/api/memory", {
      method: "POST",
      headers: { Authorization: `Bearer ${h.keyA}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remember", key: "../other-user", value: "blocked" }),
    }), h.env);
    assert.equal(invalidKey.status, 400);
    assert.equal((await invalidKey.json()).error, "invalid_memory_key");
    const emptyValue = await worker.fetch(new Request("https://jon2-worker.test/api/memory", {
      method: "POST",
      headers: { Authorization: `Bearer ${h.keyA}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remember", key: "empty", value: "   " }),
    }), h.env);
    assert.equal(emptyValue.status, 400);
    const oversizedValue = await worker.fetch(new Request("https://jon2-worker.test/api/memory", {
      method: "POST",
      headers: { Authorization: `Bearer ${h.keyA}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remember", key: "large", value: "x".repeat(4001) }),
    }), h.env);
    assert.equal(oversizedValue.status, 400);
    assert.equal(h.values.size, 0);
  });

  it("rejects expired and revoked API keys for memory access", async () => {
    const h = memoryHarness();
    await h.addRecord(h.keyA, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    const hash = await digestKey(h.keyA);
    h.env.JON2_DB.prepare = () => ({
      bind() {
        return { first: async () => ({
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          scopes_json: JSON.stringify(["api:read", "api:write"]),
          status: "revoked",
          expires_at: new Date(Date.now() + 60_000).toISOString(),
        }) };
      },
    });
    const revoked = await worker.fetch(new Request("https://jon2-worker.test/api/memory", {
      headers: { Authorization: `Bearer ${h.keyA}` },
    }), h.env);
    assert.equal(revoked.status, 401);
    h.env.JON2_DB.prepare = () => ({
      bind() {
        return { first: async () => ({
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          scopes_json: JSON.stringify(["api:read", "api:write"]),
          status: "active",
          expires_at: new Date(Date.now() - 60_000).toISOString(),
        }) };
      },
    });
    const expired = await worker.fetch(new Request("https://jon2-worker.test/api/memory", {
      headers: { Authorization: `Bearer ${h.keyA}` },
    }), h.env);
    assert.equal(expired.status, 401);
    assert.equal(h.values.size, 0);
  });

  it("fails closed when the KV binding is missing", async () => {
    const h = memoryHarness();
    await h.addRecord(h.keyA, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    const response = await worker.fetch(new Request("https://jon2-worker.test/api/memory", {
      headers: { Authorization: `Bearer ${h.keyA}` },
    }), { JON2_DB: h.env.JON2_DB });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "api_key_service_unavailable");
  });
});
