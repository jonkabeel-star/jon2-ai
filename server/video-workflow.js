"use strict";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256_RE = /^[a-f0-9]{64}$/i;

function normalizeUploadRequest(input) {
  if (!input || typeof input !== "object") throw Object.assign(new Error("بيانات طلب الرفع غير صالحة."), { status: 400 });
  const { userId, connectionId, projectId, approvalId, videoVersionSha256 } = input;
  for (const [field, value] of Object.entries({ userId, connectionId, projectId, approvalId })) {
    if (typeof value !== "string" || !UUID_RE.test(value)) {
      throw Object.assign(new Error("معرّف غير صالح في طلب الرفع."), { status: 400, field });
    }
  }
  if (typeof videoVersionSha256 !== "string" || !SHA256_RE.test(videoVersionSha256)) {
    throw Object.assign(new Error("بصمة ملف الفيديو غير صالحة."), { status: 400 });
  }
  const privacyStatus = input.privacyStatus || "private";
  if (!["private", "unlisted", "public"].includes(privacyStatus)) {
    throw Object.assign(new Error("إعداد خصوصية الفيديو غير صالح."), { status: 400 });
  }
  return { userId, connectionId, projectId, approvalId, videoVersionSha256: videoVersionSha256.toLowerCase(), privacyStatus };
}

async function createApprovedUploadJob(pool, input) {
  if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL pool is required.");
  const request = normalizeUploadRequest(input);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const approval = await client.query(
      `SELECT a.id
       FROM video_approvals a
       JOIN user_projects p ON p.id = a.project_id AND p.user_id = a.user_id
       WHERE a.id = $1 AND a.user_id = $2 AND a.project_id = $3
         AND a.approval_status = 'approved' AND a.revoked_at IS NULL
         AND a.video_version_sha256 = $4
       FOR UPDATE OF a`,
      [request.approvalId, request.userId, request.projectId, request.videoVersionSha256]
    );
    if (!approval.rowCount) {
      throw Object.assign(new Error("لا توجد موافقة سارية على نسخة الفيديو المحددة."), { status: 403, code: "VIDEO_APPROVAL_REQUIRED" });
    }

    const connection = await client.query(
      `SELECT id FROM youtube_connections
       WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
         AND granted_scopes @> ARRAY['https://www.googleapis.com/auth/youtube.upload']::text[]
       FOR UPDATE`,
      [request.connectionId, request.userId]
    );
    if (!connection.rowCount) {
      throw Object.assign(new Error("قناة YouTube غير متصلة أو لا تخص هذا الحساب."), { status: 404, code: "YOUTUBE_CONNECTION_NOT_FOUND" });
    }

    const existing = await client.query(
      `SELECT id, status, privacy_status
       FROM youtube_upload_jobs
       WHERE user_id = $1 AND project_id = $2 AND video_version_sha256 = $3
         AND status IN ('queued', 'uploading', 'uploaded')
       ORDER BY created_at DESC LIMIT 1`,
      [request.userId, request.projectId, request.videoVersionSha256]
    );
    if (existing.rowCount) {
      await client.query("COMMIT");
      return { created: false, job: existing.rows[0] };
    }

    const inserted = await client.query(
      `INSERT INTO youtube_upload_jobs
         (user_id, connection_id, project_id, approval_id, video_version_sha256, privacy_status, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'queued')
       RETURNING id, status, privacy_status`,
      [request.userId, request.connectionId, request.projectId, request.approvalId, request.videoVersionSha256, request.privacyStatus]
    );
    await client.query("COMMIT");
    return { created: true, job: inserted.rows[0] };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { normalizeUploadRequest, createApprovedUploadJob };
