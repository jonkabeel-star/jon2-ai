import { validateOwnerSession, jsonError } from "./_auth.js";
const APPROVED_CHECKPOINT_SHA256 = "edf96971187f93642f36282e270c2d2f3a6db39565b30d7898e856a49e0eaec2";
const MAX_MANIFEST_BYTES = 1024 * 1024;
const MAX_WEIGHTS_BYTES = 20 * 1024 * 1024;

function jsonError(status, error) {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer"
    }
  });
}

function safeBlobPrefix(value) {
  if (!value) return "";
  const prefix = value.replace(/^\/+|\/+$/g, "");
  if (!/^[A-Za-z0-9._/-]+$/.test(prefix) || prefix.split("/").some(part => !part || part === "." || part === "..")) {
    throw new Error("Invalid private bundle pathname configuration.");
  }
  return prefix + "/";
}

async function readPrivateBlob(env, asset) {
  if (!env.JON2_BLOB_READ_TOKEN || !env.JON2_BLOB_STORE_ID ||
      !/^store_[A-Za-z0-9]+$/.test(env.JON2_BLOB_STORE_ID)) {
    throw new Error("Private model storage is not configured.");
  }
  const prefix = safeBlobPrefix(env.JON2_BLOB_PREFIX);
  const pathname = prefix + asset;
  const url = new URL("https://" + env.JON2_BLOB_STORE_ID + ".private.blob.vercel-storage.com/" +
    pathname.split("/").map(encodeURIComponent).join("/"));

  const response = await fetch(url, {
    headers: { "Authorization": "Bearer " + env.JON2_BLOB_READ_TOKEN },
    redirect: "error"
  });
  if (!response.ok) throw new Error("Private model asset is unavailable.");
  const bytes = await response.arrayBuffer();
  const limit = asset === "manifest.json" ? MAX_MANIFEST_BYTES : MAX_WEIGHTS_BYTES;
  if (bytes.byteLength < 1 || bytes.byteLength > limit) throw new Error("Private model asset size is invalid.");
  return bytes;
}

async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function serveAsset(env, asset) {
  const bytes = await readPrivateBlob(env, asset);
  const expectedWeightsHash = (env.JON2_SAFARI_WEIGHTS_SHA256 || "").toLowerCase();
  const expectedWeightsBytes = Number(env.JON2_SAFARI_WEIGHTS_BYTES);

  if (!/^[0-9a-f]{64}$/.test(expectedWeightsHash) ||
      !Number.isSafeInteger(expectedWeightsBytes) ||
      expectedWeightsBytes < 1 || expectedWeightsBytes > MAX_WEIGHTS_BYTES) {
    return jsonError(503, "Jon2 Safari bundle integrity settings are incomplete.");
  }

  if (asset === "manifest.json") {
    let manifest;
    try {
      manifest = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return jsonError(502, "Jon2 bundle manifest is invalid.");
    }
    if (manifest?.format !== "jon2-safari-f32-v1" ||
        manifest?.checkpoint?.sha256 !== APPROVED_CHECKPOINT_SHA256 ||
        manifest?.weights_sha256 !== expectedWeightsHash ||
        manifest?.byte_length !== expectedWeightsBytes) {
      return jsonError(502, "Jon2 original checkpoint or Safari bundle fingerprint mismatch.");
    }
    return new Response(bytes, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'",
        "Referrer-Policy": "no-referrer"
      }
    });
  }

  if (bytes.byteLength !== expectedWeightsBytes ||
      await sha256Hex(bytes) !== expectedWeightsHash) {
    return jsonError(502, "Jon2 Safari weights failed SHA-256 verification.");
  }

  return new Response(bytes, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": 'attachment; filename="jon2-original-weights.bin"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
      "Referrer-Policy": "no-referrer"
    }
  });
}

export async function onRequestGet({ request, env }) {
  if (!(await validateOwnerSession(request, env))) return jsonError(401, "Owner sign-in required.");

  const asset = new URL(request.url).pathname.split("/").pop();
  if (asset !== "manifest.json" && asset !== "weights.bin") {
    return jsonError(404, "Unknown Jon2 model asset.");
  }

  try {
    return await serveAsset(env, asset);
  } catch {
    // Never include upstream URLs, tokens, or raw provider errors in a response or log.
    return jsonError(503, "Original Jon2 model storage is unavailable.");
  }
}

export async function onRequest(context) {
  if (context.request.method !== "GET" && context.request.method !== "HEAD") {
    return jsonError(405, "Method not allowed.");
  }
  if (context.request.method === "HEAD") {
    return jsonError(405, "HEAD is not supported for private model assets.");
  }
  return onRequestGet(context);
}
