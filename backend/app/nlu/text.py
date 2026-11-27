"""Text normalisation shared by every rule. Works on Devanagari, Roman Hindi and English."""
from __future__ import annotations

import re
import unicodedata

_PUNCT = re.compile(r"[.,!?;:\"'()\[\]{}।॥‘’“”-]")
_SPACE = re.compile(r"\s+")


def clean(text: str) -> str:
    """Keeps case (for display), removes punctuation incl. the Hindi danda, trims spaces."""
    s = unicodedata.normalize("NFC", text or "").replace("़", "")  # nukta: फ़ -> फ
    return _SPACE.sub(" ", _PUNCT.sub(" ", s)).strip()


def normalize(text: str) -> str:
    return clean(text).lower()


def tokens(text: str) -> list[str]:
    s = normalize(text)
    return s.split(" ") if s else []


def contains(norm_padded: str, phrase_norm: str) -> bool:
    """Whole-word / whole-phrase match. norm_padded must be ' <normalized text> '."""
    return f" {phrase_norm} " in norm_padded


def pad(norm: str) -> str:
    return f" {norm} "
