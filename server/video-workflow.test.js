"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeUploadRequest, createApprovedUploadJob } = require("./video-workflow");

const ids = {
  userId: "11111111-1111-4111-8111-111111111111",
  connectionId: "22222222-2222-4222-8222-222222222222",
  projectId: "33333333-3333-4333-8333-333333333333",
  approvalId: "44444444-4444-4444-8444-444444444444",
  videoVersionSha256: "a".repeat(64)
};

test("upload requests default to private visibility", () => {
  assert.equal(normalizeUploadRequest(ids).privacyStatus, "private");
});

test("upload requests reject malformed video hashes", () => {
  assert.throws(() => normalizeUploadRequest({ ...ids, videoVersionSha256: "not-a-hash" }), { status: 400 });
});

test("upload requests reject invalid visibility values", () => {
  assert.throws(() => normalizeUploadRequest({ ...ids, privacyStatus: "everyone" }), { status: 400 });
});

test("upload jobs require approval for the exact video hash before insert", async () => {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql.trim().split(/\\s+/).slice(0, 3).join(" "));
      if (sql.includes("FROM video_approvals")) return { rowCount: 0, rows: [] };
      return { rowCount: 0, rows: [] };
    },
    release() { calls.push("RELEASE"); }
  };
  await assert.rejects(() => createApprovedUploadJob({ connect: async () => client }, ids), { status: 403, code: "VIDEO_APPROVAL_REQUIRED" });
  assert.ok(calls.some(call => call === "ROLLBACK"));
  assert.ok(!calls.some(call => call.startsWith("INSERT INTO youtube_upload_jobs")));
  assert.ok(calls.includes("RELEASE"));
});
