"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { objectKey, buildSignedRequest } = require("./private-object-store");
const env = { R2_ACCOUNT_ID: "abc123", R2_VIDEO_BUCKET: "jon2-video-private", R2_ACCESS_KEY_ID: "access", R2_SECRET_ACCESS_KEY: "secret" };

test("accepts owner-scoped object keys and rejects traversal", () => {
  assert.equal(objectKey("users/u1/video/a.mp4"), "users/u1/video/a.mp4");
  assert.throws(() => objectKey("../secret"), /غير صالح|غير مسموح/);
  assert.throws(() => objectKey("users//a.mp4"), /غير مسموح/);
});

test("creates a deterministic SigV4 request for private R2 storage", () => {
  const result = buildSignedRequest("PUT", "users/u1/video/a.mp4", "a".repeat(64), env, new Date("2026-12-10T12:00:00.000Z"), "video/mp4");
  assert.match(result.url, /^https:\/\/abc123\.r2\.cloudflarestorage\.com\/jon2-video-private\//);
  assert.match(result.headers.Authorization, /^AWS4-HMAC-SHA256 Credential=access\//);
  assert.equal(result.headers["x-amz-content-sha256"], "a".repeat(64));
});

test("fails closed without private storage credentials", () => {
  assert.throws(() => buildSignedRequest("GET", "a.mp4", "a".repeat(64), {}), /غير مكتمل/);
});
