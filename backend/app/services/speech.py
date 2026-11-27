"""Speech-to-text chain and text-to-speech with cache + daily budget. Every external call is budgeted."""
from __future__ import annotations

import asyncio
import struct
import time

from ..config import Settings
from ..languages import WHISPER_PROMPTS, codes
from .providers import GroqClient, ProviderError, SarvamClient, SttResult
from .store import Caches, Events, Usage, sha

MIN_SECONDS, MAX_SECONDS, MAX_BYTES = 0.3, 15.0, 1_500_000


class NoSpeech(Exception):
    """The audio held no words. Not an error: the client just listens again."""


class Unavailable(Exception):
    """No engine could serve this (key not set / budget used up / provider down). Client uses its free fallback."""

    def __init__(self, reason: str, tried: list[str]):
        super().__init__(reason)
        self.reason, self.tried = reason, tried


def wav_seconds(audio: bytes) -> float | None:
    """Duration of a PCM WAV, or None if it is not a WAV we can read (then only size limits apply)."""
    if len(audio) < 44 or audio[:4] != b"RIFF" or audio[8:12] != b"WAVE":
        return None
    pos, byte_rate = 12, 0
    while pos + 8 <= len(audio):
        cid, size = audio[pos:pos + 4], struct.unpack("<I", audio[pos + 4:pos + 8])[0]
        if cid == b"fmt " and size >= 16:
            byte_rate = struct.unpack("<I", audio[pos + 16:pos + 20])[0]
        elif cid == b"data":
            return min(size, len(audio) - pos - 8) / byte_rate if byte_rate else None
        pos += 8 + size + (size & 1)
    return None


class SpeechService:
    def __init__(self, settings: Settings, sarvam: SarvamClient | None, groq: GroqClient | None,
                 usage: Usage, caches: Caches, events: Events):
        self.s, self.sarvam, self.groq = settings, sarvam, groq
        self.usage, self.caches, self.events = usage, caches, events
        self._inflight: dict[str, asyncio.Future[bytes]] = {}

    # ---------- speech -> text ----------
    def stt_engines(self) -> list[str]:
        ready = {"sarvam": self.sarvam is not None, "groq": self.groq is not None}
        return [name for name in self.s.stt_order if ready.get(name)]

    async def transcribe(self, audio: bytes, content_type: str, lang: str, keyterms: list[str]) -> SttResult:
        engines = self.stt_engines()
        if not engines:
            raise Unavailable("key_not_set", [])
        c, tried = codes(lang), []
        for name in engines:
            if not self.usage.try_consume(f"{name}_stt_calls"):
                tried.append(f"{name}:budget")
                continue
            t0 = time.perf_counter()
            try:
                if name == "sarvam":
                    res = await self.sarvam.transcribe(audio, content_type, c["sarvam"], c["sarvam_mode"], keyterms)  # type: ignore[union-attr]
                else:
                    prompt = WHISPER_PROMPTS.get(lang, "") + (" " + ", ".join(keyterms) if keyterms else "")
                    res = await self.groq.transcribe(audio, content_type, c["groq"], prompt)  # type: ignore[union-attr]
            except ProviderError as e:
                tried.append(f"{name}:{e.reason}")
                self.events.log("stt", lang=lang, provider=name, outcome="error", latency_ms=_ms(t0))
                continue
            self.events.log("stt", lang=lang, provider=name, outcome="ok" if res.text else "empty", latency_ms=_ms(t0))
            if not res.text:
                raise NoSpeech()  # silence is silence: do NOT pay a second engine to hear it
            return res
        raise Unavailable("all_failed", tried)

    # ---------- text -> speech ----------
    def tts_ready(self) -> bool:
        return self.sarvam is not None and self.s.tts_provider == "sarvam"

    async def speak(self, text: str, lang: str) -> tuple[bytes, bool]:
        """Returns (wav, from_cache). Same sentence = paid once, then served from the database forever."""
        if not self.tts_ready():
            raise Unavailable("key_not_set", [])
        tts_lang = codes(lang)["tts"]
        key = sha(self.s.sarvam_tts_model, tts_lang, text)
        cached = self.caches.get_tts(key)
        if cached:
            self.events.log("tts", lang=lang, provider="cache", outcome="cache_hit")
            return cached, True
        if key in self._inflight:  # the same sentence is being generated right now: wait for it
            return await asyncio.shield(self._inflight[key]), True
        if not self.usage.try_consume("sarvam_tts_chars", len(text)):
            raise Unavailable("budget", ["sarvam:budget"])
        fut: asyncio.Future[bytes] = asyncio.get_running_loop().create_future()
        self._inflight[key] = fut
        t0 = time.perf_counter()
        try:
            wav = await self.sarvam.speak(text, tts_lang)  # type: ignore[union-attr]
            self.caches.put_tts(key, tts_lang, text, wav)
            self.events.log("tts", lang=lang, provider="sarvam", outcome="ok", latency_ms=_ms(t0))
            fut.set_result(wav)
            return wav, False
        except ProviderError as e:
            self.events.log("tts", lang=lang, provider="sarvam", outcome="error", latency_ms=_ms(t0))
            fut.set_exception(Unavailable(e.reason, [f"sarvam:{e.reason}"]))
            fut.exception()  # mark retrieved
            raise Unavailable(e.reason, [f"sarvam:{e.reason}"]) from e
        finally:
            self._inflight.pop(key, None)


def _ms(t0: float) -> int:
    return int((time.perf_counter() - t0) * 1000)
