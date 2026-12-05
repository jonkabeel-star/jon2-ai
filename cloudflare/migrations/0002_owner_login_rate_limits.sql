-- Durable, privacy-preserving rate-limit buckets for the single-owner login.
-- bucket_key is an HMAC digest; raw client IP addresses are never stored.
CREATE TABLE IF NOT EXISTS jon2_owner_login_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  attempts INTEGER NOT NULL CHECK (attempts >= 1),
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jon2_owner_login_rate_limits_expiry
  ON jon2_owner_login_rate_limits(expires_at);
