from pathlib import Path
import sqlite3
import unittest


ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "cloudflare" / "migrations" / "0002_create_jon2_workflows.sql"
API_KEYS = ROOT / "cloudflare" / "migrations" / "0001_create_jon2_api_keys.sql"


class FlowStudioMigrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.executescript(API_KEYS.read_text(encoding="utf-8"))
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.execute(
            """INSERT INTO jon2_api_keys
            (id, key_hash, key_prefix, label, scopes_json, status, created_at, expires_at)
            VALUES (?, ?, ?, ?, ?, 'active', ?, ?)""",
            ("owner-key-0001", "a" * 64, "jon2_live_test", "test", '["api:read","api:write"]',
             "2026-01-01T00:00:00Z", "2030-01-01T00:00:00Z"),
        )

    def tearDown(self):
        self.db.close()

    def test_workflow_and_run_records_persist_with_owner(self):
        self.db.execute(
            """INSERT INTO jon2_workflows
            (id, owner_key_id, name, graph_json, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)""",
            ("flow-1", "owner-key-0001", "Test flow", '{"nodes":[],"edges":[]}', "now", "now"),
        )
        self.db.execute(
            """INSERT INTO jon2_workflow_runs
            (id, workflow_id, owner_key_id, status, result_json, created_at)
            VALUES (?, ?, ?, 'completed', ?, ?)""",
            ("run-1", "flow-1", "owner-key-0001", '{"output":"ok"}', "now"),
        )
        self.db.commit()
        self.assertEqual(self.db.execute("SELECT count(*) FROM jon2_workflows").fetchone()[0], 1)
        self.assertEqual(self.db.execute("SELECT count(*) FROM jon2_workflow_runs").fetchone()[0], 1)

    def test_unknown_owner_is_rejected(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                """INSERT INTO jon2_workflows
                (id, owner_key_id, name, graph_json, created_at, updated_at)
                VALUES ('flow-x', 'missing-owner', 'x', '{}', 'now', 'now')"""
            )

    def test_run_status_is_constrained(self):
        self.db.execute(
            """INSERT INTO jon2_workflows
            (id, owner_key_id, name, graph_json, created_at, updated_at)
            VALUES ('flow-2', 'owner-key-0001', 'Test', '{}', 'now', 'now')"""
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                """INSERT INTO jon2_workflow_runs
                (id, workflow_id, owner_key_id, status, result_json, created_at)
                VALUES ('run-bad', 'flow-2', 'owner-key-0001', 'running', '{}', 'now')"""
            )

    def test_deleting_owner_cascades_workflows_and_runs(self):
        self.db.execute(
            """INSERT INTO jon2_workflows
            (id, owner_key_id, name, graph_json, created_at, updated_at)
            VALUES ('flow-3', 'owner-key-0001', 'Test', '{}', 'now', 'now')"""
        )
        self.db.execute(
            """INSERT INTO jon2_workflow_runs
            (id, workflow_id, owner_key_id, status, result_json, created_at)
            VALUES ('run-3', 'flow-3', 'owner-key-0001', 'completed', '{}', 'now')"""
        )
        self.db.execute("DELETE FROM jon2_api_keys WHERE id = 'owner-key-0001'")
        self.assertEqual(self.db.execute("SELECT count(*) FROM jon2_workflows").fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT count(*) FROM jon2_workflow_runs").fetchone()[0], 0)


if __name__ == "__main__":
    unittest.main()
