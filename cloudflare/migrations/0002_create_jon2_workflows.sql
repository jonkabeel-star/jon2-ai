-- Jon2 Flow Studio: private workflows and durable execution records.
CREATE TABLE IF NOT EXISTS jon2_workflows (
  id TEXT PRIMARY KEY NOT NULL,
  owner_key_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT 'Untitled workflow',
  graph_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (owner_key_id) REFERENCES jon2_api_keys(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS jon2_workflows_owner_updated_idx
  ON jon2_workflows(owner_key_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS jon2_workflow_runs (
  id TEXT PRIMARY KEY NOT NULL,
  workflow_id TEXT NOT NULL,
  owner_key_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('completed', 'completed_without_output')),
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (workflow_id) REFERENCES jon2_workflows(id) ON DELETE CASCADE,
  FOREIGN KEY (owner_key_id) REFERENCES jon2_api_keys(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS jon2_workflow_runs_owner_created_idx
  ON jon2_workflow_runs(owner_key_id, created_at DESC);
