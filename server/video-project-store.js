"use strict";

const { Pool } = require("pg");
const { createStoryboard, buildImagePromptPack } = require("./video-workflow");

const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.PGSSL === "require" ? { rejectUnauthorized: true } : undefined,
      max: 3,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000
    })
  : null;

function requireDatabase() {
  if (!pool) {
    const error = new Error("خدمة حفظ مشاريع الفيديو غير مهيأة على الخادم.");
    error.status = 503;
    throw error;
  }
}

function validProjectId(value) {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function createProject(userId, project) {
  requireDatabase();
  const title = (project.title || project.idea.slice(0, 80)).trim().slice(0, 100);
  const result = await pool.query(
    `INSERT INTO user_projects (id, user_id, project_type, title, status, private_payload)
     VALUES ($1, $2, 'video', $3, 'draft', $4::jsonb)
     RETURNING id, title, status, created_at, updated_at`,
    [project.id, userId, title || "مشروع فيديو جديد", JSON.stringify(project)]
  );
  return result.rows[0];
}

async function listProjects(userId) {
  requireDatabase();
  const result = await pool.query(
    `SELECT id, title, status, created_at, updated_at
     FROM user_projects
     WHERE user_id = $1 AND project_type = 'video'
     ORDER BY updated_at DESC
     LIMIT 100`,
    [userId]
  );
  return result.rows;
}

async function getProject(userId, projectId) {
  requireDatabase();
  if (!validProjectId(projectId)) return null;
  const result = await pool.query(
    `SELECT id, title, status, private_payload, created_at, updated_at
     FROM user_projects
     WHERE id = $1 AND user_id = $2 AND project_type = 'video'
     LIMIT 1`,
    [projectId, userId]
  );
  return result.rows[0] || null;
}

async function updateDraft(userId, projectId, input) {
  requireDatabase();
  if (!validProjectId(projectId)) return null;
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const idea = typeof input.idea === "string" ? input.idea.trim() : "";
  const audience = typeof input.audience === "string" ? input.audience.trim() : "";
  const language = input.language;
  const durationSeconds = Number(input.durationSeconds);
  const genre = typeof input.genre === "string" ? input.genre.trim() : "general";

  if (!title || title.length > 100 || idea.length < 20 || idea.length > 3000 ||
      !audience || audience.length > 120 ||
      !["ar-EG", "ar", "en"].includes(language) ||
      ![60, 180, 300, 600].includes(durationSeconds) ||
      genre.length > 80) {
    const error = new Error("بيانات مسودة الفيديو غير صالحة.");
    error.status = 400;
    throw error;
  }

  const result = await pool.query(
    `UPDATE user_projects
     SET title = $3,
         private_payload = jsonb_set(
           jsonb_set(
             jsonb_set(
               jsonb_set(
                 jsonb_set(private_payload, '{title}', to_jsonb($3::text)),
                 '{idea}', to_jsonb($4::text)
               ),
               '{audience}', to_jsonb($5::text)
             ),
             '{language}', to_jsonb($6::text)
           ),
           '{durationSeconds}', to_jsonb($7::integer)
         ) || jsonb_build_object('genre', $8::text),
         updated_at = now()
     WHERE id = $1 AND user_id = $2 AND project_type = 'video'
       AND status = 'draft'
       AND COALESCE(private_payload->>'stage', 'idea') = 'idea'
     RETURNING id, title, status, private_payload, created_at, updated_at`,
    [projectId, userId, title, idea, audience, language, durationSeconds, genre]
  );
  return result.rows[0] || null;
}

async function saveStoryboard(userId, projectId, input) {
  requireDatabase();
  const existing = await getProject(userId, projectId);
  if (!existing) return null;

  const payload = existing.private_payload && typeof existing.private_payload === "object"
    ? existing.private_payload
    : {};
  if (existing.status !== "draft" || (payload.stage || "idea") !== "idea") {
    const error = new Error("لا يمكن تعديل مخطط المشاهد بعد بدء مرحلة إنتاج لاحقة.");
    error.status = 409;
    throw error;
  }

  const project = { ...payload, id: existing.id };
  const storyboard = createStoryboard(project, input.scenes);
  const promptPack = buildImagePromptPack(storyboard, input.visualStyle || "");

  const result = await pool.query(
    `UPDATE user_projects
     SET private_payload = private_payload || jsonb_build_object(
       'storyboard', $3::jsonb,
       'imagePromptPack', $4::jsonb
     ),
     updated_at = now()
     WHERE id = $1 AND user_id = $2 AND project_type = 'video'
       AND status = 'draft'
       AND COALESCE(private_payload->>'stage', 'idea') = 'idea'
     RETURNING id, title, status, private_payload, created_at, updated_at`,
    [projectId, userId, JSON.stringify(storyboard), JSON.stringify(promptPack)]
  );
  return result.rows[0] || null;
}

async function close() {
  if (pool) await pool.end();
}

module.exports = { createProject, listProjects, getProject, updateDraft, saveStoryboard, close };
