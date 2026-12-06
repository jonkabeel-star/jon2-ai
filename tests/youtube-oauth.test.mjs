import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  hasYoutubeConfig, callbackUri, randomBase64Url, base64Url, fromBase64Url,
  sha256Base64Url, encryptRefreshToken, decryptRefreshToken,
  normalizeUploadMetadata, buildVideoResource, isAllowedResumableUrl,
  oauthAuthorizationUrl, YOUTUBE_UPLOAD_SCOPE
} from "../functions/api/youtube/_shared.js";

const approvedRun = { runId: "run-test-0001", selfDeclaredMadeForKids: false, containsSyntheticMedia: false };

const env = {
  JON2_YOUTUBE_CLIENT_ID: "1234567890.apps.googleusercontent.com",
  JON2_YOUTUBE_CLIENT_SECRET: "google-client-secret-value",
  JON2_SESSION_SECRET: "s".repeat(48)
};

test("requires OAuth client credentials and the existing session master secret", () => {
  assert.equal(hasYoutubeConfig(env), true);
  assert.equal(hasYoutubeConfig({ ...env, JON2_SESSION_SECRET: "short" }), false);
  assert.equal(hasYoutubeConfig({ ...env, JON2_YOUTUBE_CLIENT_SECRET: "" }), false);
});

test("creates a same-origin fixed OAuth callback URL", () => {
  assert.equal(callbackUri(new Request("https://preview.example/api/youtube/connect")), "https://preview.example/api/youtube/callback");
});

test("base64url helpers round-trip and produce URL-safe state", () => {
  const bytes = new Uint8Array([0, 1, 2, 253, 254, 255]);
  assert.deepEqual([...fromBase64Url(base64Url(bytes))], [...bytes]);
  const state = randomBase64Url(32);
  assert.match(state, /^[A-Za-z0-9_-]{43}$/);
});

test("hashes OAuth state deterministically", async () => {
  const first = await sha256Base64Url("state-example");
  assert.equal(first, await sha256Base64Url("state-example"));
  assert.notEqual(first, await sha256Base64Url("different-state"));
});

test("encrypts refresh tokens with authenticated encryption and rejects wrong keys", async () => {
  const token = "1//refresh-token-secret-value";
  const encrypted = await encryptRefreshToken(token, env.JON2_SESSION_SECRET);
  assert.notEqual(encrypted.ciphertext, token);
  assert.equal(await decryptRefreshToken({
    refresh_token_iv: encrypted.iv,
    refresh_token_ciphertext: encrypted.ciphertext
  }, env.JON2_SESSION_SECRET), token);
  await assert.rejects(() => decryptRefreshToken({
    refresh_token_iv: encrypted.iv,
    refresh_token_ciphertext: encrypted.ciphertext
  }, "x".repeat(48)));
});

test("normalizes valid video metadata with private default privacy", () => {
  const metadata = normalizeUploadMetadata({
    ...approvedRun,
    title: "قصة عربية",
    description: "وصف",
    mimeType: "video/webm",
    fileSize: 1024,
    tags: ["قصة", "Jon2"],
    categoryId: "22"
  });
  assert.equal(metadata.privacyStatus, "private");
  assert.equal(metadata.fileSize, 1024);
  assert.equal(buildVideoResource(metadata).status.privacyStatus, "private");
  assert.equal(buildVideoResource(metadata).snippet.categoryId, "22");
  assert.equal(buildVideoResource(metadata).status.selfDeclaredMadeForKids, false);
  assert.equal(buildVideoResource(metadata).status.containsSyntheticMedia, false);
});

test("rejects invalid metadata and requires separate approval for public uploads", () => {
  assert.throws(() => normalizeUploadMetadata({ title: "", mimeType: "video/mp4", fileSize: 1 }), /عنوان الفيديو/);
  assert.throws(() => normalizeUploadMetadata({ title: "ok", mimeType: "image/png", fileSize: 1 }), /نوع الملف/);
  assert.throws(() => normalizeUploadMetadata({ ...approvedRun, title: "ok", mimeType: "video/mp4", fileSize: 1, privacyStatus: "public" }), /تأكيدًا صريحًا/);
  assert.throws(() => normalizeUploadMetadata({ ...approvedRun, title: "ok", mimeType: "video/mp4", fileSize: 1, privacyStatus: "unlisted; DROP TABLE" }), /الخصوصية/);
  assert.throws(() => normalizeUploadMetadata({ ...approvedRun, title: "ok", mimeType: "video/mp4", fileSize: 1, tags: Array(21).fill("tag") }), /الوسوم/);
  assert.equal(normalizeUploadMetadata({ ...approvedRun, title: "ok", mimeType: "video/mp4", fileSize: 1, privacyStatus: "public", publishApproval: true }).publishApproval, true);
});

test("supports explicit future private-first YouTube publication scheduling", () => {
  const publishAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const metadata = normalizeUploadMetadata({
    ...approvedRun,
    title: "موعد نشر",
    mimeType: "video/mp4",
    fileSize: 2048,
    privacyStatus: "private",
    publishAt,
    scheduleApproval: true
  });
  assert.equal(metadata.publishAt, publishAt);
  assert.equal(buildVideoResource(metadata).status.publishAt, publishAt);
  assert.throws(() => normalizeUploadMetadata({
    ...approvedRun, title: "موعد غير صالح", mimeType: "video/mp4", fileSize: 1,
    privacyStatus: "public", publishAt, scheduleApproval: true
  }), /الجدولة تتطلب/);
  assert.throws(() => normalizeUploadMetadata({
    ...approvedRun, title: "موعد قريب", mimeType: "video/mp4", fileSize: 1,
    privacyStatus: "private", publishAt: new Date(Date.now() + 60 * 1000).toISOString(), scheduleApproval: true
  }), /الجدولة تتطلب/);
});

test("only accepts the official HTTPS YouTube resumable upload endpoint", () => {
  assert.equal(isAllowedResumableUrl("https://www.googleapis.com/upload/youtube/v3/videos?upload_id=abc"), true);
  assert.equal(isAllowedResumableUrl("https://evil.example/upload/youtube/v3/videos?upload_id=abc"), false);
  assert.equal(isAllowedResumableUrl("http://www.googleapis.com/upload/youtube/v3/videos?upload_id=abc"), false);
  assert.equal(isAllowedResumableUrl("https://www.googleapis.com/upload/drive/v3/files?upload_id=abc"), false);
});

test("OAuth request uses offline access, state, PKCE and the minimum upload scope", () => {
  const url = new URL(oauthAuthorizationUrl(env, new Request("https://preview.example/api/youtube/connect"), "state", "challenge"));
  assert.equal(url.origin, "https://accounts.google.com");
  assert.equal(url.searchParams.get("access_type"), "offline");
  assert.equal(url.searchParams.get("state"), "state");
  assert.equal(url.searchParams.get("code_challenge"), "challenge");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("scope"), YOUTUBE_UPLOAD_SCOPE);
});

test("migration stores only hashed OAuth state and encrypted refresh tokens", () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const sql = readFileSync(resolve(root, "migrations/0004_jon2_youtube_oauth.sql"), "utf8");
  assert.match(sql, /jon2_youtube_oauth_states/);
  assert.match(sql, /state_hash TEXT PRIMARY KEY/);
  assert.match(sql, /code_verifier TEXT NOT NULL/);
  assert.match(sql, /jon2_youtube_connections/);
  assert.match(sql, /refresh_token_ciphertext TEXT NOT NULL/);
  assert.match(sql, /upload_url_ciphertext TEXT/);
  assert.match(sql, /access_token_ciphertext TEXT/);
  assert.match(sql, /run_id TEXT NOT NULL/);
  assert.match(sql, /jon2_youtube_upload_sessions/);
  assert.match(sql, /status TEXT NOT NULL CHECK/);
  assert.doesNotMatch(sql, /refresh_token TEXT NOT NULL/);
});

test("OAuth connect and upload routes are owner-protected", () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const connect = readFileSync(resolve(root, "functions/api/youtube/connect.js"), "utf8");
  const upload = readFileSync(resolve(root, "functions/api/youtube/upload-session.js"), "utf8");
  const status = readFileSync(resolve(root, "functions/api/youtube/status.js"), "utf8");
  const disconnect = readFileSync(resolve(root, "functions/api/youtube/disconnect.js"), "utf8");
  const chunk = readFileSync(resolve(root, "functions/api/youtube/upload-chunk.js"), "utf8");
  const uploadStatus = readFileSync(resolve(root, "functions/api/youtube/upload-status.js"), "utf8");
  assert.match(connect, /requireOwner\(request, env\)/);
  assert.match(upload, /requireOwner\(request, env, true\)/);
  assert.match(status, /requireOwner\(request, env\)/);
  assert.match(disconnect, /requireOwner\(request, env, true\)/);
  assert.match(disconnect, /oauth2\.googleapis\.com\/revoke/);
  assert.match(disconnect, /UPDATE jon2_youtube_upload_sessions SET status = 'expired'/);
  assert.match(chunk, /requireOwnerBinaryWrite\(request, env\)/);
  assert.match(chunk, /MAX_CHUNK_BYTES/);
  assert.match(chunk, /Content-Range/);
  assert.match(uploadStatus, /requireOwner\(request, env, true\)/);
  assert.match(uploadStatus, /bytes \*\//);
});

test("keeps OAuth tokens and Google upload URLs encrypted on the server", () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const uploadRoute = readFileSync(resolve(root, "functions/api/youtube/upload-session.js"), "utf8");
  const chunkRoute = readFileSync(resolve(root, "functions/api/youtube/upload-chunk.js"), "utf8");
  const renderer = readFileSync(resolve(root, "local-video-renderer.js"), "utf8");
  assert.match(uploadRoute, /Authorization: "Bearer " \+ token\.access_token/);
  assert.match(uploadRoute, /encryptedUrl\.ciphertext/);
  assert.match(uploadRoute, /encryptedAccessToken\.ciphertext/);
  assert.doesNotMatch(uploadRoute, /json\(200,\s*\{[^}]*access_token/s);
  assert.match(chunkRoute, /Authorization: "Bearer " \+ accessToken/);
  assert.doesNotMatch(renderer, /access_token|uploadUrl/);
  assert.match(renderer, /state\.uploadSessionId/);
});

test("requires a valid run id in upload metadata; server-side review proof is checked by the upload route", () => {
  assert.throws(() => normalizeUploadMetadata({ title: "ok", mimeType: "video/mp4", fileSize: 1 }), /معرّف التشغيل/);
  assert.throws(() => normalizeUploadMetadata({ ...approvedRun, runId: "bad", title: "ok", mimeType: "video/mp4", fileSize: 1 }), /معرّف التشغيل/);
  const valid = normalizeUploadMetadata({ ...approvedRun, title: "ok", mimeType: "video/mp4", fileSize: 1 });
  assert.equal(valid.runId, "run-test-0001");
  assert.equal("reviewApprovedAt" in valid, false);
  const { containsSyntheticMedia, ...withoutSyntheticDisclosure } = approvedRun;
  assert.throws(() => normalizeUploadMetadata({ ...withoutSyntheticDisclosure, title: "ok", mimeType: "video/mp4", fileSize: 1 }), /محتوى اصطناعي/);
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const uploadRoute = readFileSync(resolve(root, "functions/api/youtube/upload-session.js"), "utf8");
  assert.match(uploadRoute, /SELECT approved_at FROM jon2_automation_run_reviews/);
  assert.match(uploadRoute, /metadata\.reviewApprovedAt = review\.approved_at/);
  const reviewRoute = readFileSync(resolve(root, "functions/api/automation/reviews.js"), "utf8");
  const reviewMigration = readFileSync(resolve(root, "migrations/0005_jon2_automation_run_reviews.sql"), "utf8");
  assert.match(reviewRoute, /requireOwner\(request, env, true\)/);
  assert.match(reviewRoute, /INSERT INTO jon2_automation_run_reviews/);
  assert.match(reviewMigration, /PRIMARY KEY \(owner_id, run_id\)/);
});
