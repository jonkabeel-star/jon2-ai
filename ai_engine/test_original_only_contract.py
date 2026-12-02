"""Contract tests that public chat has no experimental model bypass."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parent
MAIN = (ROOT / "main.py").read_text(encoding="utf-8")
FRONTEND = (ROOT.parent / "frontend" / "index.html").read_text(encoding="utf-8")
PUBLIC_PAGE = (ROOT.parent / "index.html").read_text(encoding="utf-8")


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

    def test_public_and_frontend_pages_have_no_experimental_or_rule_reply_path(self):
        for page in (PUBLIC_PAGE, FRONTEND):
            self.assertNotIn("experimental", page.lower())
            self.assertNotIn("تجريبي", page)
            self.assertNotIn("تجريبية", page)
            self.assertNotIn("limitedPublicReply", page)
            self.assertNotIn("ردود محدودة بالقواعد", page)

    def test_public_and_frontend_chat_call_only_the_loaded_original_model(self):
        for page in (PUBLIC_PAGE, FRONTEND):
            self.assertIn("window.JON2_LOCAL_CLIENT.generate(normalizedValue, history)", page)
            self.assertIn("result.qualityPassed !== true", page)
            self.assertIn("isJon2ReplyDisplayable(result.answer)", page)
            self.assertIn("offlineChatUnavailable", page)


if __name__ == "__main__":
    unittest.main()
