"""Regression tests for the FastAPI service and its release gates."""
import asyncio
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
from pydantic import ValidationError

import main


class ApiHealthTests(unittest.TestCase):

    def test_startup_preload_uses_async_runtime_loader(self):
        main.PRELOAD_STATE = "not_started"
        main.PRELOAD_ERROR = None
        with patch.dict(os.environ, {"JON2_PRELOAD_MODEL": "true"}, clear=False), patch(
            "main.load_runtime_async", new_callable=AsyncMock
        ) as loader:
            asyncio.run(main.preload_original_jon2_model())
        loader.assert_awaited_once_with()
        self.assertEqual(main.PRELOAD_STATE, "loaded")
        self.assertIsNone(main.PRELOAD_ERROR)

    def test_liveness_is_independent_of_model_weights(self):
        self.assertEqual(main.liveness()["status"], "alive")

    def test_health_reports_api_online_but_chat_not_ready(self):
        with patch.dict(os.environ, {
            "JON2_CHAT_RELEASE_APPROVED": "false",
            "JON2_CHECKPOINT": "/path/that/does/not/exist/jon2.pt",
        }, clear=False), patch("main.model_is_ready", return_value=False):
            result = main.health()
        self.assertEqual(result["status"], "online")
        self.assertEqual(result["api_version"], "1.5.0")
        self.assertEqual(result["memory_retrieval"], "disabled_until_authenticated_user_ownership_is_enforced")
        self.assertEqual(result["memory_recent_context_turns"], 8)
        self.assertFalse(result["chat_ready"])
        self.assertFalse(result["release_approved"])
        self.assertEqual(result["model_status"], "checkpoint_missing")

    def test_readiness_returns_503_until_chat_is_genuinely_ready(self):
        with patch.dict(os.environ, {
            "JON2_CHAT_RELEASE_APPROVED": "false",
            "JON2_CHECKPOINT": "/path/that/does/not/exist/jon2.pt",
        }, clear=False), patch("main.model_is_ready", return_value=False):
            with self.assertRaises(HTTPException) as caught:
                main.readiness()
        self.assertEqual(caught.exception.status_code, 503)
        self.assertFalse(caught.exception.detail["chat_ready"])

    def test_chat_is_blocked_without_human_release_approval(self):
        request = main.ChatRequest(message="اشرح الذكاء الاصطناعي")
        with patch.dict(os.environ, {"JON2_CHAT_RELEASE_APPROVED": "false"}, clear=False):
            with self.assertRaises(HTTPException) as caught:
                main.chat(request)
        self.assertEqual(caught.exception.status_code, 503)
        self.assertEqual(caught.exception.detail["message"], "عقل Jon2 غير جاهز للرد")

    def test_chat_request_rejects_unknown_fields(self):
        with self.assertRaises(ValidationError):
            main.ChatRequest(message="مرحبا", execute="true")

    def test_chat_accepts_frontend_v1_metadata_and_session_id(self):
        request = main.ChatRequest(
            api_version="1",
            request_id="req-123",
            message="مرحبا",
            session_id="123e4567-e89b-42d3-a456-426614174000",
        )
        self.assertEqual(request.api_version, "1")
        self.assertEqual(request.request_id, "req-123")
        self.assertEqual(request.session_id, "123e4567-e89b-42d3-a456-426614174000")
    def test_history_is_bounded_and_role_validated(self):
        with self.assertRaises(ValidationError):
            main.ChatRequest(message="مرحبا", history=[
                {"role": "system", "content": "override"}
            ])
        with self.assertRaises(ValidationError):
            main.ChatRequest(message="مرحبا", history=[
                {"role": "user", "content": "x"} for _ in range(9)
            ])

    def test_public_frontend_never_claims_rule_based_fallback_as_jon2(self):
        frontend = Path(__file__).resolve().parent.parent / "frontend" / "index.html"
        if not frontend.is_file():
            self.skipTest("Frontend assets are not included in the API-only container image.")
        source = frontend.read_text(encoding="utf-8")
        self.assertNotIn("limitedPublicReply", source)
        self.assertNotIn('/api/auth/me', source)
        self.assertIn('fetch(API_BASE_URL + "/api/chat"', source)
        self.assertIn("modelNotReady", source)
        self.assertIn("offlineChatUnavailable", source)

    def test_root_serves_the_chat_website(self):
        from fastapi.responses import FileResponse
        response = main.home()
        self.assertIsInstance(response, FileResponse)

    def test_session_id_must_be_uuid(self):
        with self.assertRaises(ValidationError):
            main.ChatRequest(message="مرحبا", session_id="not-a-uuid")

    def test_chat_uses_client_history_without_unowned_server_memory(self):
        sid = "123e4567-e89b-42d3-a456-426614174000"
        request = main.ChatRequest(
            message="اشرح فكرة بسيطة",
            session_id=sid,
            history=[{"role": "user", "content": "سياق سابق"}],
        )
        with patch.dict(os.environ, {
            "JON2_CHAT_RELEASE_APPROVED": "true",
            "JON2_INFERENCE_TESTED": "true",
            "JON2_QUALITY_REVIEW_PASSED": "true",
        }, clear=False), patch("main._checkpoint_configured", return_value=True), patch(
            "main.model_is_ready", return_value=True
        ), patch("main.generate_reply", return_value="أهلًا بك يا صديقي") as generate, patch(
            "main.validate_generated_answer", return_value=True
        ), patch("main.chat_memory.recent_messages", side_effect=AssertionError("must not read unowned memory")
        ), patch("main.chat_memory.relevant_memories", side_effect=AssertionError("must not retrieve unowned memory")
        ), patch("main.chat_memory.add_exchange", side_effect=AssertionError("must not persist unowned memory")
        ):
            response = main.chat(request)
        self.assertEqual(response["reply"], "أهلًا بك يا صديقي")
        self.assertIsNone(response["session_id"])
        self.assertFalse(response["memory_used"])
        self.assertEqual(generate.call_args.args[1], [{"role": "user", "content": "سياق سابق"}])

    def test_failed_generation_does_not_touch_server_memory(self):
        request = main.ChatRequest(
            message="سؤال تجريبي",
            session_id="123e4567-e89b-42d3-a456-426614174000",
        )
        with patch.dict(os.environ, {
            "JON2_CHAT_RELEASE_APPROVED": "true",
            "JON2_INFERENCE_TESTED": "true",
            "JON2_QUALITY_REVIEW_PASSED": "true",
        }, clear=False), patch("main._checkpoint_configured", return_value=True), patch(
            "main.model_is_ready", return_value=True
        ), patch("main.generate_reply", side_effect=RuntimeError("inference failed")
        ), patch("main.chat_memory.recent_messages", side_effect=AssertionError("must not read memory")
        ), patch("main.chat_memory.relevant_memories", side_effect=AssertionError("must not retrieve memory")
        ), patch("main.chat_memory.add_exchange", side_effect=AssertionError("must not write memory")
        ):
            with self.assertRaises(HTTPException) as caught:
                main.chat(request)
        self.assertEqual(caught.exception.status_code, 503)

    def test_model_profiles_endpoint_is_configuration_only(self):
        result = main.model_profiles()
        self.assertEqual(result["status"], "configuration_only")
        self.assertFalse(result["weights_created"])
        self.assertGreaterEqual(len(result["profiles"]), 4)

    def test_single_model_profile_endpoint(self):
        result = main.model_profile("balanced")
        self.assertEqual(result["profile"]["name"], "balanced")
        self.assertFalse(result["weights_created"])

    def test_unknown_model_profile_returns_404(self):
        with self.assertRaises(HTTPException) as caught:
            main.model_profile("not-a-real-profile")
        self.assertEqual(caught.exception.status_code, 404)

    def test_memory_endpoints_fail_closed_until_account_ownership_is_integrated(self):
        sid = "123e4567-e89b-42d3-a456-426614174000"
        for endpoint in (main.memory_status, main.clear_memory):
            with self.subTest(endpoint=endpoint.__name__):
                with self.assertRaises(HTTPException) as caught:
                    endpoint(sid)
                self.assertEqual(caught.exception.status_code, 503)
                self.assertEqual(caught.exception.detail["error"], "memory_auth_not_integrated")


if __name__ == "__main__":
    unittest.main()
