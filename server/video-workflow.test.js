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
      calls.push(sql.trim().split(/\s+/).slice(0, 3).join(" "));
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


test("upload job is queued privately only after exact approval and upload scope checks", async () => {
  const statements = [];
  const client = {
    async query(sql, params) {
      statements.push({ sql, params });
      if (sql.includes("FROM video_approvals")) return { rowCount: 1, rows: [{ id: ids.approvalId }] };
      if (sql.includes("FROM youtube_connections")) {
        assert.match(sql, /granted_scopes\s+@>/);
        assert.ok(sql.includes("youtube.upload"));
        return { rowCount: 1, rows: [{ id: ids.connectionId }] };
      }
      if (sql.includes("FROM youtube_upload_jobs")) return { rowCount: 0, rows: [] };
      if (sql.includes("INSERT INTO youtube_upload_jobs")) {
        assert.equal(params[5], "private");
        return { rowCount: 1, rows: [{ id: "job-1", status: "queued", privacy_status: "private" }] };
      }
      return { rowCount: 0, rows: [] };
    },
    release() {}
  };
  const result = await createApprovedUploadJob({ connect: async () => client }, ids);
  assert.equal(result.created, true);
  assert.equal(result.job.privacy_status, "private");
  assert.ok(statements.some(item => item.sql === "COMMIT"));
});

test("duplicate active uploads return the existing job without inserting another", async () => {
  let inserted = false;
  const client = {
    async query(sql) {
      if (sql.includes("FROM video_approvals")) return { rowCount: 1, rows: [{ id: ids.approvalId }] };
      if (sql.includes("FROM youtube_connections")) return { rowCount: 1, rows: [{ id: ids.connectionId }] };
      if (sql.includes("FROM youtube_upload_jobs")) return { rowCount: 1, rows: [{ id: "existing-job", status: "queued", privacy_status: "private" }] };
      if (sql.includes("INSERT INTO youtube_upload_jobs")) inserted = true;
      return { rowCount: 0, rows: [] };
    },
    release() {}
  };
  const result = await createApprovedUploadJob({ connect: async () => client }, ids);
  assert.equal(result.created, false);
  assert.equal(result.job.id, "existing-job");
  assert.equal(inserted, false);
});
