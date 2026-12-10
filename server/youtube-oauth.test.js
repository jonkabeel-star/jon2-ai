"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createPkce, buildAuthorizationUrl, encryptRefreshToken, decryptRefreshToken } = require("./youtube-oauth");

const env = {
  GOOGLE_CLIENT_ID: "client-id.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "secret",
  GOOGLE_REDIRECT_URI: "https://example.com/api/youtube/oauth/callback",
  YOUTUBE_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64")
};

test("builds an OAuth URL with state and PKCE and requests offline access", () => {
  const pkce = createPkce();
  const url = new URL(buildAuthorizationUrl(pkce, env));
  assert.equal(url.searchParams.get("state"), pkce.state);
  assert.equal(url.searchParams.get("code_challenge"), pkce.challenge);
  assert.equal(url.searchParams.get("access_type"), "offline");
  assert.ok(url.searchParams.get("scope").includes("youtube.upload"));
});

test("encrypts refresh tokens with authenticated AES-256-GCM and decrypts them", () => {
  const encrypted = encryptRefreshToken("refresh-token-example-123", env);
  assert.equal(decryptRefreshToken(encrypted.ciphertext, env), "refresh-token-example-123");
  const tampered = Buffer.from(encrypted.ciphertext);
  tampered[tampered.length - 1] ^= 1;
  assert.throws(() => decryptRefreshToken(tampered, env));
});

test("refuses missing OAuth and encryption configuration", () => {
  assert.throws(() => buildAuthorizationUrl(createPkce(), {}), /OAuth غير مكتمل/);
  assert.throws(() => encryptRefreshToken("refresh-token-example", {}), /مفتاح تشفير/);
});
