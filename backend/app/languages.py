"""The three languages DriveSafe v1 supports, and how each engine names them."""
from __future__ import annotations

from typing import Literal

Lang = Literal["hi", "en", "hinglish"]
LANGS: tuple[Lang, ...] = ("hi", "en", "hinglish")

# Speech-to-text AUTO-DETECTS the language (tested 27 Nov): forcing Hindi turned English speech into garbage on
# Groq ("Call the customer" -> "जाओ अबस्तुमर"). Code-mix keeps English words in English, Hindi in Devanagari.
# Hinglish replies are written Devanagari + English words (e.g. "Navigation शुरू कर रहा हूँ।") so TTS reads them well.
ENGINE_CODES: dict[str, dict[str, str | None]] = {
    "hi": {"sarvam": "unknown", "sarvam_mode": "codemix", "groq": None, "tts": "hi-IN", "web": "hi-IN"},
    "en": {"sarvam": "unknown", "sarvam_mode": "codemix", "groq": None, "tts": "en-IN", "web": "en-IN"},
    "hinglish": {"sarvam": "unknown", "sarvam_mode": "codemix", "groq": None, "tts": "hi-IN", "web": "hi-IN"},
}

# Whisper (Groq) follows the style of its prompt. One mixed prompt keeps English in English and Hindi in Devanagari:
# tested: "Call the customer." -> English, "कस्टमर को कॉल करो" -> "Customer को call करो।"
WHISPER_PROMPT = "Take me to Shivajinagar by bike. Call the customer. मुझे बाइक से हिंजवडी जाना है। Customer को call करो।"
WHISPER_PROMPTS: dict[str, str] = {"hi": WHISPER_PROMPT, "en": WHISPER_PROMPT, "hinglish": WHISPER_PROMPT}


def spoken_lang(code: str | None) -> str | None:
    """Engine language label -> 'en' / 'hi' ('en-IN', 'English' -> 'en'; 'hi-IN', 'Hindi' -> 'hi')."""
    c = (code or "").strip().lower()
    if c.startswith("en"):
        return "en"
    if c.startswith("hi"):
        return "hi"
    return None


def codes(lang: str) -> dict[str, str]:
    return ENGINE_CODES.get(lang, ENGINE_CODES["hi"])
