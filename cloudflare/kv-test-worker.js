const TEST_PREFIX = "__jon2_kv_probe__:";

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}

async function digest(value) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

function constantTimeEqual(left, right) {
  if (!(left instanceof Uint8Array) || !(right instanceof Uint8Array) || left.length !== 32 || right.length !== 32) return false;
  let diff = 0;
  for (let i = 0; i < 32; i += 1) diff |= left[i] ^ right[i];
  return diff === 0;
}

async function authorized(request, env) {
  const expected = typeof env.JON2_KV_TEST_TOKEN === "string" ? env.JON2_KV_TEST_TOKEN : "";
  const header = request.headers.get("Authorization") || "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (expected.length < 32 || supplied.length < 32) return false;
  return constantTimeEqual(await digest(expected), await digest(supplied));
}

function requireTestKV(env) {
  const kv = env.JON2_MEMORY_TEST;
  if (!kv || typeof kv.put !== "function" || typeof kv.get !== "function" || typeof kv.delete !== "function") {
    throw new Error("test_kv_binding_missing");
  }
  return kv;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      return json({ service: "jon2-kv-isolated-test", status: "ready" });
    }
    if (url.pathname !== "/test" || request.method !== "POST") {
      return json({ error: "not_found" }, 404);
    }
    if (!await authorized(request, env)) return json({ error: "unauthorized" }, 401);

    let kv;
    let key;
    try {
      kv = requireTestKV(env);
      const nonce = crypto.randomUUID();
      key = TEST_PREFIX + nonce;
      const value = "jon2-kv-roundtrip:" + nonce;
      await kv.put(key, value, { expirationTtl: 120 });
      const actual = await kv.get(key);
      const readMatches = actual === value;
      await kv.delete(key);
      const deletedValue = await kv.get(key);
      const deleteMatches = deletedValue === null;
      return json({
        passed: readMatches && deleteMatches,
        checks: {
          bindingAvailable: true,
          write: true,
          readMatches,
          delete: true,
          deletedKeyAbsent: deleteMatches,
        },
        testKeyRemoved: deleteMatches,
      }, readMatches && deleteMatches ? 200 : 500);
    } catch (error) {
      if (kv && key) {
        try { await kv.delete(key); } catch {}
      }
      return json({
        passed: false,
        error: error instanceof Error ? error.message : "kv_test_failed",
      }, 500);
    }
  },
};
