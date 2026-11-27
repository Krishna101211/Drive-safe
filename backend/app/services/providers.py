"""Thin clients for Sarvam AI and Groq. Keys stay here on the server.

Verified against the official docs on 27 Nov 2026:
  Sarvam STT  POST https://api.sarvam.ai/speech-to-text      (multipart; saaras:v4; mode codemix; keyterms)
  Sarvam TTS  POST https://api.sarvam.ai/text-to-speech      (json; bulbul:v4-flash; base64 WAV in "audios")
  Groq STT    POST https://api.groq.com/openai/v1/audio/transcriptions  (whisper-large-v3-turbo)
  Groq LLM    POST https://api.groq.com/openai/v1/chat/completions      (openai/gpt-oss-20b, JSON mode)
"""
from __future__ import annotations

import asyncio
import base64
import json
import math
from dataclasses import dataclass

import httpx

from ..nlu.rules import is_hallucination

SARVAM = "https://api.sarvam.ai"
GROQ = "https://api.groq.com/openai/v1"


class ProviderError(Exception):
    def __init__(self, provider: str, reason: str, status: int | None = None):
        super().__init__(f"{provider}: {reason} ({status})")
        self.provider, self.reason, self.status = provider, reason, status


@dataclass
class SttResult:
    text: str
    provider: str
    confidence: float = 0.0
    language: str | None = None


def _retry_after(r: httpx.Response) -> float | None:
    try:
        return float(r.headers.get("retry-after", ""))
    except ValueError:
        return None


def _raise_for(provider: str, r: httpx.Response) -> None:
    if r.status_code >= 400:
        reason = {401: "bad_key", 403: "bad_key", 402: "no_credits", 429: "rate_limited"}.get(r.status_code, "error")
        raise ProviderError(provider, reason, r.status_code)


class SarvamClient:
    name = "sarvam"

    def __init__(self, key: str, http: httpx.AsyncClient, stt_model: str, tts_model: str):
        self.key, self.http, self.stt_model, self.tts_model = key, http, stt_model, tts_model

    async def transcribe(self, audio: bytes, content_type: str, lang_code: str, mode: str,
                         keyterms: list[str]) -> SttResult:
        files = {"file": ("clip.wav", audio, content_type or "audio/wav")}
        data = {"model": self.stt_model, "mode": mode, "language_code": lang_code}
        if keyterms:  # helps spell place names; saaras:v4 only, max 50 terms of 64 chars
            data["keyterms"] = json.dumps([k[:64] for k in keyterms[:50]], ensure_ascii=False)
        try:
            r = await self.http.post(f"{SARVAM}/speech-to-text", headers={"api-subscription-key": self.key},
                                     data=data, files=files, timeout=15)
        except httpx.HTTPError as e:
            raise ProviderError(self.name, "network") from e
        _raise_for(self.name, r)
        body = r.json()
        text = (body.get("transcript") or "").strip()
        return SttResult(text="" if is_hallucination(text) else text, provider=self.name, language=body.get("language_code"))

    async def speak(self, text: str, lang_code: str) -> bytes:
        payload = {"text": text, "language_code": lang_code, "model": self.tts_model, "speech_sample_rate": 22050}
        try:
            r = await self.http.post(f"{SARVAM}/text-to-speech", headers={"api-subscription-key": self.key},
                                     json=payload, timeout=15)
        except httpx.HTTPError as e:
            raise ProviderError(self.name, "network") from e
        _raise_for(self.name, r)
        audios = r.json().get("audios") or []
        if not audios:
            raise ProviderError(self.name, "empty_audio", r.status_code)
        return base64.b64decode(audios[0])


class GroqClient:
    name = "groq"

    def __init__(self, key: str, http: httpx.AsyncClient, stt_model: str, llm_model: str):
        self.key, self.http, self.stt_model, self.llm_model = key, http, stt_model, llm_model

    @property
    def _auth(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.key}"}

    async def transcribe(self, audio: bytes, content_type: str, language: str | None, prompt: str) -> SttResult:
        files = {"file": ("clip.wav", audio, content_type or "audio/wav")}
        data = {"model": self.stt_model, "prompt": prompt[:800], "response_format": "verbose_json", "temperature": "0"}
        if language:  # None = auto-detect (forcing Hindi garbles English speech)
            data["language"] = language
        try:
            r = await self.http.post(f"{GROQ}/audio/transcriptions", headers=self._auth, data=data, files=files, timeout=15)
        except httpx.HTTPError as e:
            raise ProviderError(self.name, "network") from e
        _raise_for(self.name, r)
        body = r.json()
        segments = body.get("segments")
        if segments:  # Whisper invents words from noise: drop segments it thinks are silence
            kept = [s for s in segments if float(s.get("no_speech_prob", 0)) < 0.6]
            text = " ".join(str(s.get("text", "")).strip() for s in kept).strip()
            conf = sum(math.exp(float(s.get("avg_logprob", 0))) for s in kept) / len(kept) if kept else 0.0
        else:
            text, conf = str(body.get("text", "")).strip(), 0.0
        if is_hallucination(text):
            text = ""
        return SttResult(text=text, provider=self.name, confidence=round(min(1.0, conf), 3), language=body.get("language"))

    async def chat_json(self, system: str, user: str) -> dict:
        payload = {
            "model": self.llm_model,
            "temperature": 0,
            "max_completion_tokens": 300,
            "reasoning_effort": "low",
            "response_format": {"type": "json_object"},
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        }
        for attempt in (1, 2):
            try:
                r = await self.http.post(f"{GROQ}/chat/completions", headers=self._auth, json=payload, timeout=6)
            except httpx.HTTPError as e:
                raise ProviderError(self.name, "network") from e
            wait = _retry_after(r)
            if r.status_code == 429 and attempt == 1 and wait is not None and wait <= 2:
                await asyncio.sleep(wait)  # free-tier per-minute limit: one short wait, then the free rules take over
                continue
            break
        _raise_for(self.name, r)
        try:
            return json.loads(r.json()["choices"][0]["message"]["content"])
        except (KeyError, IndexError, TypeError, json.JSONDecodeError) as e:
            raise ProviderError(self.name, "bad_json", r.status_code) from e
