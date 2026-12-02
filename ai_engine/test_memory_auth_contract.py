"""Static security contract tests for the unauthenticated memory API lockdown.

These tests intentionally use only the Python standard library so the CI
security check does not need to download PyTorch or connect to a database.
"""
import ast
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAIN_PATH = ROOT / "ai_engine" / "main.py"
DOC_PATH = ROOT / "ai_engine" / "CHAT_MEMORY.md"


def _functions(tree):
    return {
        node.name: node
        for node in ast.walk(tree)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
    }


class MemoryAuthLockdownTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = MAIN_PATH.read_text(encoding="utf-8")
        cls.tree = ast.parse(cls.source)
        cls.functions = _functions(cls.tree)

    def test_memory_guard_fails_closed_with_503(self):
        guard = self.functions["_memory_auth_unavailable"]
        calls = [
            node for node in ast.walk(guard)
            if isinstance(node, ast.Call)
            and isinstance(node.func, ast.Name)
            and node.func.id == "HTTPException"
        ]
        self.assertEqual(len(calls), 1)
        keywords = {item.arg: item.value for item in calls[0].keywords}
        self.assertIsInstance(keywords["status_code"], ast.Constant)
        self.assertEqual(keywords["status_code"].value, 503)
        self.assertIn("memory_auth_not_integrated", ast.unparse(keywords["detail"]))

    def test_memory_routes_delegate_to_the_fail_closed_guard(self):
        for name in ("memory_status", "clear_memory"):
            with self.subTest(route=name):
                calls = [
                    node for node in ast.walk(self.functions[name])
                    if isinstance(node, ast.Call)
                    and isinstance(node.func, ast.Name)
                    and node.func.id == "_memory_auth_unavailable"
                ]
                self.assertEqual(len(calls), 1)

    def test_chat_does_not_read_or_write_unowned_server_memory(self):
        chat = self.functions["chat"]
        calls = [
            node for node in ast.walk(chat)
            if isinstance(node, ast.Call)
            and isinstance(node.func, ast.Attribute)
            and isinstance(node.func.value, ast.Name)
            and node.func.value.id == "chat_memory"
        ]
        self.assertEqual(calls, [])
        request_session_refs = [
            node for node in ast.walk(chat)
            if isinstance(node, ast.Attribute)
            and isinstance(node.value, ast.Name)
            and node.value.id == "request"
            and node.attr == "session_id"
        ]
        self.assertEqual(request_session_refs, [])

    def test_health_and_documentation_disclose_memory_lockdown(self):
        self.assertIn(
            "disabled_until_authenticated_user_ownership_is_enforced",
            self.source,
        )
        docs = DOC_PATH.read_text(encoding="utf-8")
        self.assertIn("503 memory_auth_not_integrated", docs)
        self.assertIn("verified account session", docs)


if __name__ == "__main__":
    unittest.main()
