"""Test helpers. NO test ever calls Sarvam or Groq: a fake transport answers and counts calls."""
from __future__ import annotations

import base64
import json
import struct
from dataclasses import replace

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.services.db import Database


def wav(seconds: float, rate: int = 16000) -> bytes:
    n = int(seconds * rate)
    data = b"\x00\x01" * n
    header = b"RIFF" + struct.pack("<I", 36 + len(data)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, rate, rate * 2, 2, 16)
    return header + b"data" + struct.pack("<I", len(data)) + data


class FakeApis:
    """Plays Sarvam + Groq. Set .sarvam_stt / .groq_stt / .llm to change answers; .calls counts by URL."""

    def __init__(self) -> None:
        self.calls: dict[str, int] = {}
        self.sarvam_stt: tuple[int, dict] = (200, {"transcript": "शिवाजीनगर चलो", "language_code": "hi-IN"})
        self.groq_stt: tuple[int, dict] = (200, {"text": "शिवाजीनगर चलो", "segments": [
            {"text": "शिवाजीनगर चलो", "avg_logprob": -0.1, "no_speech_prob": 0.01}]})
        self.tts: tuple[int, dict] = (200, {"audios": [base64.b64encode(b"RIFFfakewav").decode()]})
        self.llm: dict = {"intent": "directions", "destination": "FC Road Starbucks", "origin": None, "mode": None, "query": None}

    def handler(self, request: httpx.Request) -> httpx.Response:
        path = request.url.host + request.url.path
        self.calls[path] = self.calls.get(path, 0) + 1
        if path == "api.sarvam.ai/speech-to-text":
            return httpx.Response(self.sarvam_stt[0], json=self.sarvam_stt[1])
        if path == "api.sarvam.ai/text-to-speech":
            return httpx.Response(self.tts[0], json=self.tts[1])
        if path == "api.groq.com/openai/v1/audio/transcriptions":
            return httpx.Response(self.groq_stt[0], json=self.groq_stt[1])
        if path == "api.groq.com/openai/v1/chat/completions":
            return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps(self.llm)}}]})
        return httpx.Response(404)

    def n(self, suffix: str) -> int:
        return sum(v for k, v in self.calls.items() if k.endswith(suffix))


@pytest.fixture
def fake() -> FakeApis:
    return FakeApis()


@pytest.fixture
def make_client(fake: FakeApis, tmp_path):
    """make_client(sarvam=True, groq=True, **setting_overrides) -> TestClient with an isolated SQLite DB."""
    clients = []

    def _make(sarvam: bool = True, groq: bool = True, **over) -> TestClient:
        s = Settings(sarvam_api_key="test-sarvam" if sarvam else "", groq_api_key="test-groq" if groq else "",
                     static_dir=tmp_path / "no-web", data_dir=tmp_path)
        s = replace(s, **over)
        http = httpx.AsyncClient(transport=httpx.MockTransport(fake.handler))
        db = Database(f"sqlite+pysqlite:///{tmp_path / f'test{len(clients)}.db'}")
        c = TestClient(create_app(s, http=http, db=db))
        c.__enter__()
        clients.append(c)
        return c

    yield _make
    for c in clients:
        c.__exit__(None, None, None)
