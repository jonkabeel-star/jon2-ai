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
