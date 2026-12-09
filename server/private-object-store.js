"use strict";

const crypto = require("crypto");
const fs = require("fs/promises");
const { createReadStream } = require("fs");
const path = require("path");
const { pipeline } = require("stream/promises");
const { Readable } = require("stream");

function objectKey(value) {
  if (typeof value !== "string" || value.length > 900 || value.startsWith("/") || value.includes("\\")) {
    throw new TypeError("مفتاح تخزين الملف غير صالح.");
  }
  const segments = value.split("/");
  if (segments.some(part => !part || part === "." || part === ".." || !/^[a-zA-Z0-9._-]+$/.test(part))) {
    throw new TypeError("مفتاح تخزين الملف يحتوي مسارًا غير مسموح.");
  }
  return value;
}

function config(env = process.env) {
  const account = env.R2_ACCOUNT_ID || "";
  const bucket = env.R2_VIDEO_BUCKET || "";
  const accessKey = env.R2_ACCESS_KEY_ID || "";
  const secretKey = env.R2_SECRET_ACCESS_KEY || "";
  if (![account, bucket, accessKey, secretKey].every(Boolean)) {
    throw Object.assign(new Error("إعداد مساحة تخزين الفيديو الخاصة R2 غير مكتمل."), { status: 503 });
  }
  if (!/^[a-z0-9-]{3,63}$/.test(bucket)) throw new Error("اسم حاوية الفيديو غير صالح.");
  return { account, bucket, accessKey, secretKey, endpoint: `https://${account}.r2.cloudflarestorage.com` };
}

function hmac(key, value, encoding) {
  return crypto.createHmac("sha256", key).update(value, "utf8").digest(encoding);
}

function buildSignedRequest(method, keyInput, payloadHash, env = process.env, now = new Date(), contentType = "") {
  const cfg = config(env);
  const key = objectKey(keyInput);
  const encodedKey = key.split("/").map(encodeURIComponent).join("/");
  const canonicalUri = `/${encodeURIComponent(cfg.bucket)}/${encodedKey}`;
  const url = new URL(canonicalUri, cfg.endpoint);
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const headers = {
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate
  };
  if (contentType) headers["content-type"] = contentType;
  const signedHeaders = Object.keys(headers).sort().join(";");
  const canonicalHeaders = Object.keys(headers).sort().map(name => `${name}:${headers[name].trim()}\n`).join("");
  const canonicalRequest = [method, canonicalUri, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${date}/auto/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, crypto.createHash("sha256").update(canonicalRequest).digest("hex")].join("\n");
  const dateKey = hmac(`AWS4${cfg.secretKey}`, date);
  const regionKey = hmac(dateKey, "auto");
  const serviceKey = hmac(regionKey, "s3");
  const signingKey = hmac(serviceKey, "aws4_request");
  const signature = hmac(signingKey, stringToSign, "hex");
  headers.Authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  return { url: url.toString(), headers };
}

async function hashFile(filePath) {
  const hash = crypto.createHash("sha256");
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  return hash.digest("hex");
}

async function putFile(localPath, key, contentType = "application/octet-stream", env = process.env) {
  const stat = await fs.stat(localPath);
  if (!stat.isFile() || stat.size < 1) throw new Error("ملف التخزين غير صالح.");
  const digest = await hashFile(localPath);
  const signed = buildSignedRequest("PUT", key, digest, env, new Date(), contentType);
  const response = await fetch(signed.url, {
    method: "PUT",
    headers: { ...signed.headers, "Content-Length": String(stat.size) },
    body: Readable.toWeb(createReadStream(localPath)),
    duplex: "half",
    signal: AbortSignal.timeout(30 * 60 * 1000)
  });
  if (!response.ok) throw Object.assign(new Error(`فشل حفظ الملف في R2 (HTTP ${response.status}).`), { status: 502 });
  return { objectKey: objectKey(key), sha256: digest, sizeBytes: stat.size, contentType };
}

async function getFile(key, destinationPath, env = process.env) {
  const signed = buildSignedRequest("GET", key, crypto.createHash("sha256").update("").digest("hex"), env);
  const response = await fetch(signed.url, { headers: signed.headers, signal: AbortSignal.timeout(30 * 60 * 1000) });
  if (!response.ok || !response.body) throw Object.assign(new Error(`تعذر تنزيل ملف R2 (HTTP ${response.status}).`), { status: 502 });
  await fs.mkdir(path.dirname(destinationPath), { recursive: true });
  await pipeline(Readable.fromWeb(response.body), await fs.open(destinationPath, "w").then(handle => handle.createWriteStream()));
  return { path: destinationPath, sizeBytes: (await fs.stat(destinationPath)).size };
}

async function deleteObject(key, env = process.env) {
  const signed = buildSignedRequest("DELETE", key, crypto.createHash("sha256").update("").digest("hex"), env);
  const response = await fetch(signed.url, { method: "DELETE", headers: signed.headers, signal: AbortSignal.timeout(15000) });
  if (!response.ok && response.status !== 404) throw Object.assign(new Error(`تعذر حذف ملف R2 (HTTP ${response.status}).`), { status: 502 });
  return { deleted: response.ok || response.status === 404 };
}

module.exports = { objectKey, buildSignedRequest, putFile, getFile, deleteObject };
