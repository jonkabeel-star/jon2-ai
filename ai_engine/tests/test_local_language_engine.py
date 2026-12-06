import pytest

from local_language_engine import engine_configured, engine_status, _endpoint


def test_default_engine_endpoint_is_local(monkeypatch):
    monkeypatch.delenv("JON2_LOCAL_LLM_URL", raising=False)
    monkeypatch.delenv("JON2_ALLOW_REMOTE_LOCAL_LLM", raising=False)
    assert engine_configured() is True
    assert _endpoint() == "http://127.0.0.1:1234/v1/chat/completions"


def test_remote_endpoint_is_rejected_by_default(monkeypatch):
    monkeypatch.setenv("JON2_LOCAL_LLM_URL", "https://example.com/v1/chat/completions")
    monkeypatch.delenv("JON2_ALLOW_REMOTE_LOCAL_LLM", raising=False)
    assert engine_configured() is False
    assert engine_status()["configured"] is False


def test_remote_endpoint_requires_explicit_opt_in(monkeypatch):
    monkeypatch.setenv("JON2_LOCAL_LLM_URL", "https://example.com/v1/chat/completions")
    monkeypatch.setenv("JON2_ALLOW_REMOTE_LOCAL_LLM", "true")
    assert _endpoint() == "https://example.com/v1/chat/completions"


def test_invalid_endpoint_is_rejected(monkeypatch):
    monkeypatch.setenv("JON2_LOCAL_LLM_URL", "file:///tmp/model")
    with pytest.raises(ValueError):
        _endpoint()
