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

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function decodeJsonPart(value) {
  const bytes = decodeBase64Url(value);
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function validateAccessAssertion(request, env) {
  const assertion = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!assertion || assertion.length > 16384) return null;

  const parts = assertion.split(".");
  if (parts.length !== 3) return null;

  let header;
  let claims;
  try {
    header = decodeJsonPart(parts[0]);
    claims = decodeJsonPart(parts[1]);
  } catch {
    return null;
  }

  if (header.alg !== "RS256" || typeof header.kid !== "string") return null;
  if (!env.CF_ACCESS_TEAM_DOMAIN || !env.CF_ACCESS_AUD || !env.JON2_OWNER_EMAIL) return null;

  let teamUrl;
  try {
    teamUrl = new URL(env.CF_ACCESS_TEAM_DOMAIN);
  } catch {
    return null;
  }
  if (teamUrl.protocol !== "https:" || teamUrl.pathname !== "/" || teamUrl.search || teamUrl.hash) return null;
  const issuer = teamUrl.origin;

  const now = Math.floor(Date.now() / 1000);
  if (claims.iss !== issuer || !Number.isFinite(claims.exp) || claims.exp <= now) return null;
  if (Number.isFinite(claims.nbf) && claims.nbf > now + 60) return null;
  if (Number.isFinite(claims.iat) && claims.iat > now + 60) return null;
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(env.CF_ACCESS_AUD)) return null;
  if (typeof claims.email !== "string" ||
      claims.email.trim().toLowerCase() !== env.JON2_OWNER_EMAIL.trim().toLowerCase()) return null;

  let jwksResponse;
  try {
    jwksResponse = await fetch(new URL("/cdn-cgi/access/certs", issuer), {
      headers: { "Accept": "application/json" },
      redirect: "error"
    });
  } catch {
    return null;
  }
  if (!jwksResponse.ok) return null;
  const jwks = await jwksResponse.json().catch(() => null);
  const jwk = jwks?.keys?.find(key => key.kid === header.kid && key.kty === "RSA" && key.use === "sig");
  if (!jwk) return null;

  try {
    const publicKey = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      decodeBase64Url(parts[2]),
      new TextEncoder().encode(parts[0] + "." + parts[1])
    );
    return valid ? claims : null;
  } catch {
    return null;
  }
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
  const identity = await validateAccessAssertion(request, env);
  if (!identity) return jsonError(403, "Owner authentication required.");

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
