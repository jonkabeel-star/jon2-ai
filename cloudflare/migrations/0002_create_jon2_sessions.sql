-- Browser sessions for Jon2. Store only SHA-256 token digests.
-- Apply only to the isolated jon2-memory-session-test D1 database.
CREATE TABLE IF NOT EXISTS jon2_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  session_token_hash TEXT NOT NULL UNIQUE,
  api_key_id TEXT NOT NULL,
  csrf_token_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  FOREIGN KEY (api_key_id) REFERENCES jon2_api_keys(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS jon2_sessions_key_expiry_idx
  ON jon2_sessions(api_key_id, expires_at);

CREATE INDEX IF NOT EXISTS jon2_sessions_expiry_idx
  ON jon2_sessions(expires_at);
