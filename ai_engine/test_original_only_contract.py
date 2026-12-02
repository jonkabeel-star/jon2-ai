"""Contract tests that public chat has no experimental model bypass."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
MAIN = (ROOT / "main.py").read_text(encoding="utf-8")
FRONTEND = (ROOT.parent / "frontend" / "index.html").read_text(encoding="utf-8")


class OriginalOnlyContractTests(unittest.TestCase):
    def test_backend_has_no_experimental_chat_switch(self):
        self.assertNotIn("_experimental_chat_enabled", MAIN)
        self.assertNotIn("JON2_EXPERIMENTAL_CHAT_ENABLED", MAIN)
        self.assertNotIn("experimental_mode", MAIN)

    def test_backend_requires_release_gate_and_original_generator(self):
        route = MAIN.split('@app.post("/api/chat")', 1)[1]
        self.assertIn("if not _public_release_ready():", route)
        self.assertIn("reply = generate_reply(", route)
        self.assertNotIn("generate_raw_reply(", route)
        self.assertIn("if not validate_generated_answer(reply):", route)

    def test_frontend_has_no_experimental_mode_or_label(self):
        self.assertNotIn("experimental", FRONTEND.lower())
        self.assertNotIn("تجريبي", FRONTEND)
        self.assertNotIn("تجريبية", FRONTEND)

    def test_local_chat_calls_the_loaded_original_jon2_client(self):
        self.assertIn("window.JON2_LOCAL_CLIENT.generate(normalizedValue, history)", FRONTEND)
        self.assertIn("result.qualityPassed !== true", FRONTEND)


if __name__ == "__main__":
    unittest.main()
