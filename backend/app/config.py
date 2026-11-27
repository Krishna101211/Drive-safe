"""All settings come from environment variables. Every one is optional: the app starts with none."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


def _key(name: str) -> str:
    """A key copied from .env.example ("your_..._here") or left blank counts as 'not set'."""
    v = os.getenv(name, "").strip()
    return "" if not v or v.lower().startswith("your_") or v.lower().endswith("_here") else v


def _int(name: str, default: int) -> int:
    try:
        return max(0, int(os.getenv(name, str(default))))
    except ValueError:
        return default


def _bool(name: str, default: bool) -> bool:
    v = os.getenv(name)
    return default if v is None or not v.strip() else v.strip().lower() in {"1", "true", "yes", "on"}


def _str(name: str, default: str) -> str:
    """Empty or missing -> default (so copying .env.example with blank lines changes nothing)."""
    return (os.getenv(name) or "").strip() or default


def _list(name: str, default: str) -> tuple[str, ...]:
    return tuple(x.strip().lower() for x in _str(name, default).split(",") if x.strip())


@dataclass(frozen=True)
class Settings:
    # keys (server only, never sent to the browser or the APK)
    sarvam_api_key: str = ""
    groq_api_key: str = ""

    # which engines, in which order
    stt_order: tuple[str, ...] = ("sarvam", "groq")
    tts_provider: str = "sarvam"  # "sarvam" or "none" (device voice only, zero API calls)
    nlu_llm: bool = True  # Groq LLM understands every request; free rules are the backup

    # models (verified 27 Nov 2026)
    sarvam_stt_model: str = "saaras:v4"
    sarvam_tts_model: str = "bulbul:v4-flash"
    groq_stt_model: str = "whisper-large-v3-turbo"
    groq_llm_model: str = "openai/gpt-oss-20b"

    # daily budgets (reset at midnight IST). Protect the free tiers / credits.
    limits: dict[str, int] = field(default_factory=lambda: {
        "sarvam_stt_calls": 150,
        "sarvam_tts_chars": 3000,
        "groq_stt_calls": 1500,
        "groq_llm_calls": 800,
    })

    data_dir: Path = Path("data")
    static_dir: Path = Path("static")
    allowed_origins: tuple[str, ...] = ()
    release: str = "v2"

    @classmethod
    def from_env(cls) -> "Settings":
        base = Path(__file__).resolve().parent.parent  # backend/
        return cls(
            sarvam_api_key=_key("SARVAM_API_KEY"),
            groq_api_key=_key("GROQ_API_KEY"),
            stt_order=_list("STT_ORDER", "sarvam,groq"),
            tts_provider=_str("TTS_PROVIDER", "sarvam").lower(),
            nlu_llm=_bool("NLU_LLM_FALLBACK", True),
            limits={
                "sarvam_stt_calls": _int("LIMIT_SARVAM_STT_CALLS_PER_DAY", 150),
                "sarvam_tts_chars": _int("LIMIT_SARVAM_TTS_CHARS_PER_DAY", 3000),
                "groq_stt_calls": _int("LIMIT_GROQ_STT_CALLS_PER_DAY", 1500),
                "groq_llm_calls": _int("LIMIT_GROQ_LLM_CALLS_PER_DAY", 800),
            },
            data_dir=Path(_str("DATA_DIR", str(base / "data"))),
            static_dir=Path(_str("STATIC_DIR", str(base.parent / "dist"))),
            allowed_origins=tuple(o.strip() for o in _str("ALLOWED_ORIGINS", "").split(",") if o.strip()),
            release=_str("RELEASE", "v2"),
        )

    @property
    def sarvam_ready(self) -> bool:
        return bool(self.sarvam_api_key)

    @property
    def groq_ready(self) -> bool:
        return bool(self.groq_api_key)
