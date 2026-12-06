CREATE TABLE IF NOT EXISTS jon2_automation_run_reviews (
  owner_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  approved_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, run_id)
);

CREATE INDEX IF NOT EXISTS idx_jon2_automation_run_reviews_approved
  ON jon2_automation_run_reviews(owner_id, approved_at DESC);
