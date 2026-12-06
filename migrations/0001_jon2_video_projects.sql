CREATE TABLE IF NOT EXISTS jon2_video_projects (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'in_progress', 'approved', 'uploaded')),
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jon2_video_projects_owner_updated
  ON jon2_video_projects(owner_id, updated_at DESC);
