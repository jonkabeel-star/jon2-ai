CREATE TABLE IF NOT EXISTS jon2_youtube_oauth_states (
  state_hash TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  code_verifier TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jon2_youtube_oauth_states_expiry
  ON jon2_youtube_oauth_states(expires_at);

CREATE TABLE IF NOT EXISTS jon2_youtube_connections (
  owner_id TEXT PRIMARY KEY NOT NULL,
  refresh_token_iv TEXT NOT NULL,
  refresh_token_ciphertext TEXT NOT NULL,
  scopes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS jon2_youtube_upload_sessions (
  session_id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  upload_url_iv TEXT,
  upload_url_ciphertext TEXT,
  access_token_iv TEXT,
  access_token_ciphertext TEXT,
  access_token_expires_at TEXT,
  file_size INTEGER NOT NULL,
  mime_type TEXT NOT NULL,
  privacy_status TEXT NOT NULL,
  run_id TEXT NOT NULL,
  review_approved_at TEXT NOT NULL,
  publish_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('uploading', 'completed', 'expired')),
  video_id TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jon2_youtube_upload_sessions_owner_updated
  ON jon2_youtube_upload_sessions(owner_id, updated_at DESC);
