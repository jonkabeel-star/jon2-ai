"use strict";

const { Pool } = require("pg");
const pool = process.env.DATABASE_URL ? new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === "require" ? { rejectUnauthorized: true } : undefined,
  max: 4,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
}) : null;

function db() {
  if (!pool) throw Object.assign(new Error("قاعدة PostgreSQL غير مهيأة. لم يتم إنشاء قاعدة بيانات جديدة."), { status: 503 });
  return pool;
}

async function saveTrendCandidates(userId, candidates) {
  const client = await db().connect();
  let saved = 0;
  try {
    await client.query("BEGIN");
    for (const item of candidates) {
      if (!item.title || !item.sourceUrl || !/^https:\/\//i.test(item.sourceUrl)) continue;
      await client.query(
        `INSERT INTO video_trend_candidates
          (user_id, source_name, source_url, feed_url, title, topic, locale, observed_at, source_confidence, signals)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
         ON CONFLICT (user_id, source_name, source_url) DO UPDATE SET
           title = EXCLUDED.title, topic = EXCLUDED.topic, observed_at = EXCLUDED.observed_at,
           collected_at = now(), source_confidence = EXCLUDED.source_confidence, signals = EXCLUDED.signals`,
        [userId, item.source, item.sourceUrl, item.feedUrl || null, item.title, item.topic || null, item.locale || "EG",
          item.observedAt || new Date().toISOString(), Math.max(0, Math.min(100, Number(item.sourceConfidence) || 0)),
          JSON.stringify({ viewCount: item.viewCount || null, channelTitle: item.channelTitle || null, videoId: item.videoId || null })]
      );
      saved++;
    }
    await client.query("COMMIT");
    return { saved };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function listTrendCandidates(userId, limit = 50) {
  const result = await db().query(
    `SELECT id, source_name, source_url, title, topic, locale, observed_at, collected_at, source_confidence, signals
     FROM video_trend_candidates WHERE user_id = $1
     ORDER BY observed_at DESC LIMIT $2`,
    [userId, Math.max(1, Math.min(100, Number(limit) || 50))]
  );
  return result.rows;
}

async function saveChannelProfile(userId, input) {
  const result = await db().query(
    `INSERT INTO youtube_channel_profiles
      (user_id, connection_id, niche, audience, language, preferred_formats, preferred_topics, excluded_topics, brand_voice, publishing_cadence)
     SELECT $1, c.id, $3, $4, $5, $6, $7, $8, $9, $10
     FROM youtube_connections c WHERE c.id = $2 AND c.user_id = $1 AND c.revoked_at IS NULL
     ON CONFLICT (user_id, connection_id) DO UPDATE SET
       niche = EXCLUDED.niche, audience = EXCLUDED.audience, language = EXCLUDED.language,
       preferred_formats = EXCLUDED.preferred_formats, preferred_topics = EXCLUDED.preferred_topics,
       excluded_topics = EXCLUDED.excluded_topics, brand_voice = EXCLUDED.brand_voice,
       publishing_cadence = EXCLUDED.publishing_cadence, updated_at = now()
     RETURNING *`,
    [userId, input.connectionId, input.niche, input.audience, input.language || "ar-EG",
      input.formats || ["9:16"], input.topics || [], input.avoidTopics || [],
      input.brandVoice || null, input.publishingCadence || null]
  );
  if (!result.rowCount) throw Object.assign(new Error("قناة YouTube غير متصلة بهذا الحساب."), { status: 404 });
  return result.rows[0];
}

async function getChannelProfile(userId, connectionId) {
  const result = await db().query(
    "SELECT * FROM youtube_channel_profiles WHERE user_id = $1 AND connection_id = $2 LIMIT 1",
    [userId, connectionId]
  );
  return result.rows[0] || null;
}

async function createVideoProject(userId, input) {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      `INSERT INTO user_projects (user_id, project_type, title, status, private_payload)
       VALUES ($1, 'video', $2, 'draft', $3::jsonb) RETURNING id, title, status, created_at`,
      [userId, input.title, JSON.stringify({ brief: input.brief, channelConnectionId: input.connectionId || null })]
    );
    const project = inserted.rows[0];
    await client.query(
      `INSERT INTO generation_jobs (user_id, project_id, tool, status, idempotency_key)
       VALUES ($1, $2, 'video', 'queued', $3)`,
      [userId, project.id, input.idempotencyKey]
    );
    await client.query("COMMIT");
    return project;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23505") throw Object.assign(new Error("تم إرسال هذا المشروع بالفعل."), { status: 409 });
    throw error;
  } finally {
    client.release();
  }
}

async function listVideoProjects(userId, limit = 30) {
  const result = await db().query(
    `SELECT p.id, p.title, p.status, p.created_at, p.updated_at,
            j.id AS job_id, j.status AS job_status, j.attempts, j.error_code
     FROM user_projects p LEFT JOIN generation_jobs j ON j.project_id = p.id AND j.user_id = p.user_id
     WHERE p.user_id = $1 AND p.project_type = 'video'
     ORDER BY p.updated_at DESC LIMIT $2`,
    [userId, Math.max(1, Math.min(100, Number(limit) || 30))]
  );
  return result.rows;
}


async function listActiveChannelProfiles() {
  const result = await db().query(
    `SELECT p.user_id, p.connection_id, p.niche, p.audience, p.language,
            p.preferred_formats, p.preferred_topics, p.excluded_topics, p.publishing_cadence
     FROM youtube_channel_profiles p
     JOIN youtube_connections c ON c.id = p.connection_id AND c.user_id = p.user_id AND c.revoked_at IS NULL
     ORDER BY p.updated_at DESC`
  );
  return result.rows;
}

async function saveIdeaPlan(userId, connectionId, planType, periodStart, ideas, sources) {
  const result = await db().query(
    `INSERT INTO video_idea_plans (user_id, connection_id, plan_type, period_start, ideas, sources)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb)
     ON CONFLICT (user_id, connection_id, plan_type, period_start) DO UPDATE SET
       ideas = EXCLUDED.ideas, sources = EXCLUDED.sources, updated_at = now()
     RETURNING id, plan_type, period_start, ideas, sources, updated_at`,
    [userId, connectionId, planType, periodStart, JSON.stringify(ideas), JSON.stringify(sources)]
  );
  return result.rows[0];
}

async function listIdeaPlans(userId, limit = 14) {
  const result = await db().query(
    `SELECT id, connection_id, plan_type, period_start, ideas, sources, created_at, updated_at
     FROM video_idea_plans WHERE user_id = $1
     ORDER BY period_start DESC, plan_type LIMIT $2`,
    [userId, Math.max(1, Math.min(60, Number(limit) || 14))]
  );
  return result.rows;
}

async function claimNextJob(workerId) {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE generation_jobs SET status = 'queued', locked_at = NULL, locked_by = NULL,
         available_at = now(), updated_at = now()
       WHERE status = 'running' AND locked_at < now() - interval '20 minutes'`
    );
    const result = await client.query(
      `SELECT id FROM generation_jobs
       WHERE status = 'queued' AND available_at <= now() AND attempts < max_attempts
       ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1`
    );
    if (!result.rowCount) {
      await client.query("COMMIT");
      return null;
    }
    const job = await client.query(
      `UPDATE generation_jobs SET status = 'running', attempts = attempts + 1,
        locked_at = now(), locked_by = $2, updated_at = now()
       WHERE id = $1 RETURNING *`,
      [result.rows[0].id, workerId]
    );
    await client.query("COMMIT");
    return job.rows[0];
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function finishJob(jobId, workerId, outcome) {
  const result = await db().query(
    `UPDATE generation_jobs SET
       status = CASE WHEN $3::boolean THEN 'succeeded'
                     WHEN attempts < max_attempts THEN 'queued' ELSE 'failed' END,
       output_object_key = CASE WHEN $3::boolean THEN $4 ELSE output_object_key END,
       error_code = CASE WHEN $3::boolean THEN NULL ELSE $5 END,
       available_at = CASE WHEN NOT $3::boolean AND attempts < max_attempts
                           THEN now() + make_interval(secs => LEAST(900, 15 * power(2, GREATEST(attempts - 1, 0))::int))
                           ELSE available_at END,
       finished_at = CASE WHEN $3::boolean OR attempts >= max_attempts THEN now() ELSE NULL END,
       locked_at = NULL, locked_by = NULL, updated_at = now()
     WHERE id = $1 AND locked_by = $2 AND status = 'running'
     RETURNING id, status, attempts, available_at`,
    [jobId, workerId, Boolean(outcome.success), outcome.objectKey || null, outcome.errorCode || null]
  );
  if (!result.rowCount) throw Object.assign(new Error("مهمة العمل لم تعد مملوكة لهذا العامل."), { status: 409 });
  return result.rows[0];
}



async function addVideoAsset(userId, projectId, asset) {
  const owner = await db().query(
    "SELECT id FROM user_projects WHERE id = $1 AND user_id = $2 AND project_type = 'video'",
    [projectId, userId]
  );
  if (!owner.rowCount) throw Object.assign(new Error("مشروع الفيديو غير موجود."), { status: 404 });
  const result = await db().query(
    `INSERT INTO video_assets
      (user_id, project_id, object_key, media_type, mime_type, sha256, size_bytes, rights_status, source_url)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING id, object_key, media_type, mime_type, sha256, size_bytes, rights_status, created_at`,
    [userId, projectId, asset.objectKey, asset.mediaType, asset.mimeType, asset.sha256, asset.sizeBytes,
      asset.rightsStatus || "needs_review", asset.sourceUrl || null]
  );
  return result.rows[0];
}

async function getVideoAssets(userId, projectId, assetIds = null) {
  const result = await db().query(
    `SELECT id, object_key, media_type, mime_type, sha256, size_bytes, rights_status
     FROM video_assets WHERE user_id = $1 AND project_id = $2
       AND ($3::uuid[] IS NULL OR id = ANY($3::uuid[])) ORDER BY created_at`,
    [userId, projectId, assetIds]
  );
  return result.rows;
}

async function createVideoVersion(userId, projectId, render) {
  const result = await db().query(
    `INSERT INTO video_versions
      (user_id, project_id, version_number, mp4_object_key, mp4_sha256, duration_seconds, width, height, metadata)
     SELECT $1, $2, COALESCE(MAX(version_number), 0) + 1, $3, $4, $5, $6, $7, $8::jsonb
     FROM video_versions WHERE user_id = $1 AND project_id = $2
     RETURNING id, version_number, mp4_object_key, mp4_sha256, duration_seconds, width, height, created_at`,
    [userId, projectId, render.objectKey, render.sha256, Math.round(render.durationSeconds), render.width, render.height, JSON.stringify(render.metadata || {})]
  );
  return result.rows[0];
}

async function createVideoApproval(userId, projectId, sha256) {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const eligible = await client.query(
      `SELECT v.id FROM video_versions v
       WHERE v.user_id = $1 AND v.project_id = $2 AND v.mp4_sha256 = $3
         AND EXISTS (SELECT 1 FROM video_assets a WHERE a.user_id = $1 AND a.project_id = $2 AND a.media_type IN ('image','video'))
         AND NOT EXISTS (SELECT 1 FROM video_assets a WHERE a.user_id = $1 AND a.project_id = $2
           AND a.rights_status NOT IN ('owned','licensed','public_domain'))`,
      [userId, projectId, sha256]
    );
    if (!eligible.rowCount) throw Object.assign(new Error("لا يمكن اعتماد هذه النسخة: تحقق من وجودها ومراجعة حقوق جميع الأصول."), { status: 403 });
    const approval = await client.query(
      `INSERT INTO video_approvals (user_id, project_id, video_version_sha256, approval_status)
       VALUES ($1,$2,$3,'approved')
       ON CONFLICT (user_id, project_id, video_version_sha256) DO UPDATE SET
         approval_status = 'approved', approved_at = now(), revoked_at = NULL
       RETURNING id, video_version_sha256, approval_status, approved_at`,
      [userId, projectId, sha256]
    );
    await client.query("COMMIT");
    return approval.rows[0];
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function queueApprovedUpload(userId, input) {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const approval = await client.query(
      `SELECT id FROM video_approvals
       WHERE id = $1 AND user_id = $2 AND project_id = $3 AND video_version_sha256 = $4
         AND approval_status = 'approved' AND revoked_at IS NULL FOR UPDATE`,
      [input.approvalId, userId, input.projectId, input.sha256]
    );
    const connection = await client.query(
      `SELECT id FROM youtube_connections WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
       AND granted_scopes @> ARRAY['https://www.googleapis.com/auth/youtube.upload']::text[] FOR UPDATE`,
      [input.connectionId, userId]
    );
    const version = await client.query(
      "SELECT id FROM video_versions WHERE user_id = $1 AND project_id = $2 AND mp4_sha256 = $3",
      [userId, input.projectId, input.sha256]
    );
    if (!approval.rowCount || !connection.rowCount || !version.rowCount) {
      throw Object.assign(new Error("القناة أو الموافقة أو نسخة الفيديو غير صالحة للرفع."), { status: 403 });
    }
    let thumbnailObjectKey = null;
    if (input.thumbnailAssetId) {
      const thumbnail = await client.query(
        `SELECT object_key FROM video_assets WHERE id = $1 AND user_id = $2 AND project_id = $3
         AND media_type = 'thumbnail' AND rights_status IN ('owned','licensed','public_domain')`,
        [input.thumbnailAssetId, userId, input.projectId]
      );
      if (!thumbnail.rowCount) throw Object.assign(new Error("الصورة المصغرة غير موجودة أو حقوقها غير معتمدة."), { status: 403 });
      thumbnailObjectKey = thumbnail.rows[0].object_key;
    }
    const duplicate = await client.query(
      `SELECT id, status FROM youtube_upload_jobs
       WHERE user_id = $1 AND project_id = $2 AND video_version_sha256 = $3
         AND status IN ('queued','uploading','uploaded') LIMIT 1`,
      [userId, input.projectId, input.sha256]
    );
    if (duplicate.rowCount) {
      await client.query("COMMIT");
      return { created: false, job: duplicate.rows[0] };
    }
    const inserted = await client.query(
      `INSERT INTO youtube_upload_jobs
       (user_id, connection_id, project_id, approval_id, video_version_sha256,
        privacy_status, title, description, tags, category_id, scheduled_at, thumbnail_object_key, status)
       VALUES ($1,$2,$3,$4,$5,'private',$6,$7,$8,$9,$10,$11,'queued')
       RETURNING id, status, privacy_status, scheduled_at`,
      [userId, input.connectionId, input.projectId, input.approvalId, input.sha256,
        input.title, input.description || "", input.tags || [], input.categoryId || "22",
        input.scheduledAt || null, thumbnailObjectKey]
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

async function listUploadJobs(userId, limit = 30) {
  const result = await db().query(
    `SELECT id, project_id, video_version_sha256, youtube_video_id, privacy_status, status,
            scheduled_at, error_code, created_at, finished_at
     FROM youtube_upload_jobs WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [userId, Math.max(1, Math.min(100, Number(limit) || 30))]
  );
  return result.rows;
}

async function claimNextUploadJob(workerId) {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE youtube_upload_jobs SET status = 'failed', error_code = 'UPLOAD_OUTCOME_UNKNOWN',
         finished_at = now(), locked_at = NULL, locked_by = NULL, updated_at = now()
       WHERE status = 'uploading' AND locked_at < now() - interval '30 minutes'`
    );
    const picked = await client.query(
      `SELECT id FROM youtube_upload_jobs
       WHERE status = 'queued' AND available_at <= now() AND attempts < max_attempts
       ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1`
    );
    if (!picked.rowCount) {
      await client.query("COMMIT");
      return null;
    }
    const updated = await client.query(
      `UPDATE youtube_upload_jobs SET status = 'uploading', attempts = attempts + 1,
         locked_at = now(), locked_by = $2, updated_at = now()
       WHERE id = $1 RETURNING id`,
      [picked.rows[0].id, workerId]
    );
    await client.query("COMMIT");
    return updated.rows[0] || null;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function getUploadJob(jobId, workerId) {
  const result = await db().query(
    `SELECT j.*, v.mp4_object_key, v.mp4_sha256, v.metadata AS video_metadata,
            c.channel_id, c.channel_title, p.title AS project_title,
            a.approval_status, a.revoked_at AS approval_revoked_at
     FROM youtube_upload_jobs j
     JOIN video_versions v ON v.project_id = j.project_id AND v.user_id = j.user_id
       AND v.mp4_sha256 = j.video_version_sha256
     JOIN youtube_connections c ON c.id = j.connection_id AND c.user_id = j.user_id
       AND c.revoked_at IS NULL
     JOIN user_projects p ON p.id = j.project_id AND p.user_id = j.user_id
     JOIN video_approvals a ON a.id = j.approval_id AND a.user_id = j.user_id
       AND a.project_id = j.project_id AND a.video_version_sha256 = j.video_version_sha256
     WHERE j.id = $1 AND j.locked_by = $2 AND j.status = 'uploading'
     LIMIT 1`,
    [jobId, workerId]
  );
  if (!result.rowCount) throw Object.assign(new Error("تعذر التحقق من نسخة الفيديو أو موافقتها قبل الرفع."), { status: 403 });
  const job = result.rows[0];
  if (job.approval_status !== "approved" || job.approval_revoked_at || job.approval_id == null) {
    throw Object.assign(new Error("موافقة الفيديو غير سارية."), { status: 403 });
  }
  if (job.privacy_status !== "private") {
    throw Object.assign(new Error("عامل الرفع الحالي يسمح بالرفع الخاص فقط."), { status: 403 });
  }
  return job;
}

async function completeUploadJob(jobId, workerId, result) {
  const updated = await db().query(
    `UPDATE youtube_upload_jobs SET status = 'uploaded', youtube_video_id = $3,
       privacy_status = $4, finished_at = now(), locked_at = NULL, locked_by = NULL,
       error_code = NULL, updated_at = now()
     WHERE id = $1 AND locked_by = $2 AND status = 'uploading'
     RETURNING id, youtube_video_id, status, privacy_status`,
    [jobId, workerId, result.videoId, result.privacyStatus || "private"]
  );
  if (!updated.rowCount) throw Object.assign(new Error("فقد عامل الرفع ملكية المهمة."), { status: 409 });
  return updated.rows[0];
}

async function failUploadJob(jobId, workerId, errorCode) {
  const updated = await db().query(
    `UPDATE youtube_upload_jobs SET
       status = CASE WHEN $3 IN ('YOUTUBE_UPLOAD_UNCERTAIN','APPROVAL_OR_PERMISSION_BLOCKED') THEN 'failed' WHEN attempts < max_attempts THEN 'queued' ELSE 'failed' END,
       error_code = $3,
       available_at = CASE WHEN $3 NOT IN ('YOUTUBE_UPLOAD_UNCERTAIN','APPROVAL_OR_PERMISSION_BLOCKED') AND attempts < max_attempts
         THEN now() + make_interval(secs => LEAST(1800, 30 * power(2, GREATEST(attempts - 1, 0))::int))
         ELSE available_at END,
       finished_at = CASE WHEN $3 IN ('YOUTUBE_UPLOAD_UNCERTAIN','APPROVAL_OR_PERMISSION_BLOCKED') OR attempts >= max_attempts THEN now() ELSE NULL END,
       locked_at = NULL, locked_by = NULL, updated_at = now()
     WHERE id = $1 AND locked_by = $2 AND status = 'uploading'
     RETURNING id, status, attempts, error_code`,
    [jobId, workerId, String(errorCode || "UPLOAD_FAILED").slice(0, 100)]
  );
  return updated.rows[0] || null;
}

module.exports = {
  saveTrendCandidates, listTrendCandidates, saveChannelProfile, getChannelProfile,
  createVideoProject, listVideoProjects, claimNextJob, finishJob
};
