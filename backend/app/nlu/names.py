"""Contact names and dictated messages, tuned for Indian speech.

Speech-to-text writes the same name many ways: "राहुल", "Rahul", "Raahul"; "Shreyas" may come back as "Shrayas",
"Vaibhav" as "Vebhav". Riders save contacts in English letters, Hindi letters, or a mix. So names are compared by
SOUND, not spelling:
  1. Devanagari is converted to English letters (राहुल -> rahul).
  2. Spellings that sound alike become the same key (sh/s, v/w, ee/i, aa/a, ph/f, z/j, kh/k, double letters...).
  3. Exact or prefix match on those keys first; only if nothing matches, the closest-sounding names.

clean_message() removes the person and the command words from a dictated message:
  "मम्मी को बोलो खाना रख देना" -> "खाना रख देना";  "message Rahul" -> None (DriveSafe asks what to write).
"""
from __future__ import annotations

import re
from difflib import SequenceMatcher

from .text import clean, normalize

# ---------------- Devanagari -> English letters (enough for names) ----------------

_VOWELS = {"अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au",
           "ऋ": "ri", "ऑ": "o", "ॲ": "e"}
_MATRAS = {"ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ृ": "ri",
           "ॉ": "o", "ॅ": "e"}
_CONS = {"क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
         "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
         "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "ळ": "l", "व": "v",
         "श": "sh", "ष": "sh", "स": "s", "ह": "h"}
_VIRAMA = "्"
_NASAL = {"ं": "n", "ँ": "n", "ः": "h"}


def _translit_word(w: str) -> str:
    out: list[str] = []
    i, n = 0, len(w)
    while i < n:
        ch = w[i]
        if ch in _CONS:
            out.append(_CONS[ch])
            nxt = w[i + 1] if i + 1 < n else ""
            if nxt in _MATRAS:
                out.append(_MATRAS[nxt])
                i += 2
                continue
            if nxt == _VIRAMA:
                i += 2
                continue
            # inherent "a", dropped at the end of a word ("राहुल" -> rahul) unless after a conjunct ("आदित्य" -> aditya)
            at_end = i + 1 >= n or nxt in _NASAL and i + 2 >= n
            after_conjunct = i >= 2 and w[i - 1] == _VIRAMA
            if not at_end or after_conjunct:
                out.append("a")
            i += 1
            continue
        out.append(_VOWELS.get(ch) or _MATRAS.get(ch) or _NASAL.get(ch) or (ch if ch.isascii() else ""))
        i += 1
    return "".join(out)


def to_latin(text: str) -> str:
    """'राहुल शर्मा' -> 'rahul sharma' (approximate, for matching only)."""
    return " ".join(_translit_word(w) for w in normalize(text).split())


# ---------------- sound-alike key ----------------

_SOUND = [
    ("ksh", "x"), ("chh", "c"), ("ch", "c"), ("sh", "s"), ("ph", "f"), ("kh", "k"), ("gh", "g"), ("jh", "j"),
    ("th", "t"), ("dh", "d"), ("bh", "b"), ("w", "v"), ("z", "j"), ("q", "k"), ("ck", "k"), ("ee", "i"), ("oo", "u"),
    ("aa", "a"), ("ai", "e"), ("ay", "e"), ("ei", "e"), ("au", "o"), ("ou", "o"), ("y", "i"),
]


def sound_key(word: str) -> str:
    """'Shreyas' / 'Shrayas' / 'श्रेयस' -> close keys. Also merges double letters and a final 'a' / 'h'."""
    s = to_latin(word) if re.search(r"[ऀ-ॿ]", word) else normalize(word)
    s = re.sub(r"[^a-z]", "", s)
    for a, b in _SOUND:
        s = s.replace(a, b)
    s = re.sub(r"(.)\1+", r"\1", s)  # "Pappu" -> "papu"
    if len(s) > 3 and s[-1] in "ah":  # "Shreya" ~ "Shrey", "Sneha" ~ "Sneh"
        s = s[:-1]
    return s


def _tokens(name: str) -> list[str]:
    return [k for k in (sound_key(t) for t in normalize(name).split()) if k]


# ---------------- matching ----------------

_NOISE = {"ji", "जी", "bhai", "भाई", "sir", "सर", "madam", "मैडम", "didi", "दीदी", "bhaiya", "भैया", "ko", "को",
          "sirf", "सिर्फ", "सिर्फ़", "just", "only", "wala", "wale", "wali", "वाला", "वाले", "वाली", "the"}
MIN_SCORE = 0.75


def match_names(query: str, names: list[list[str]]) -> list[int]:
    """Index of the contacts whose name (or alias) sounds like `query`, best first.

    names[i] = the contact's name plus its aliases. Every word the rider said must match some word of the name:
    exact / prefix match on the sound key first; if no contact matches that way, the closest-sounding ones
    (score >= MIN_SCORE, and within 0.05 of the best, so 'Shrayas' -> 'Shreyas' but two similar names both come back).
    """
    words = [w for w in normalize(query).split() if w not in _NOISE]
    q = [k for k in (sound_key(w) for w in words) if k]
    if not q:
        return []
    keys = [[t for nm in group for t in _tokens(nm)] for group in names]

    # a word matches the start of a name word only when it has 3+ letters: "पे" must not find "Peth"
    def hit(qk: str, t: str) -> bool:
        return t == qk or (len(qk) >= 3 and t.startswith(qk))

    exact = [i for i, ts in enumerate(keys) if ts and all(any(hit(qk, t) for t in ts) for qk in q)]
    if exact:
        # "Aditya Zope" said and saved exactly like that: it wins over "Aditya Zope Gym" / "... College"
        whole = [i for i in exact if any(_tokens(nm) == q for nm in names[i])]
        return whole or exact

    scored: list[tuple[float, int]] = []
    for i, ts in enumerate(keys):
        if not ts:
            continue
        per_word = [max(SequenceMatcher(None, qk, t).ratio() for t in ts) for qk in q if len(qk) >= 3]
        if per_word and min(per_word) >= MIN_SCORE:
            scored.append((min(per_word), i))
    if not scored:
        return []
    scored.sort(reverse=True)
    best = scored[0][0]
    return [i for s, i in scored if s >= best - 0.05]


# ---------------- dictated message ----------------

_MSG_WORDS = r"message|msg|मैसेज|मेसेज|संदेश|sms|एसएमएस|telegram|टेलीग्राम|whatsapp|व्हाट्सएप"
_VERBS = (r"bol do|bolo|bol|batao|bata do|bhejo|bhej do|bhej|karo|kar do|likho|likh do|kah do|keh do|kaho|"
          r"बोल दो|बोलो|बताओ|बता दो|बताइए|भेजो|भेज दो|करो|कर दो|लिखो|लिख दो|कह दो|कहो|send|tell|write")
_LEAD = re.compile(rf"^(?P<who>.{{1,40}}?)\s+(?:ko|को|se|से|ke liye|के लिए)\s+(?:(?:{_MSG_WORDS})\s+)?(?:(?:pe|पर|par)\s+)?"
                   rf"(?:(?:{_VERBS})\s+)?(?:(?:ki|कि|that|saying)\s+)?", re.IGNORECASE)
_LEAD_EN = re.compile(rf"^(?:send\s+(?:a\s+)?(?:{_MSG_WORDS})\s+to|tell|message|text)\s+(?P<rest>.+)$", re.IGNORECASE)
_THAT = re.compile(r"^(?:that|saying)\s+", re.IGNORECASE)


def _strip_english_lead(m: str, contact_name: str | None) -> str | None:
    """'Tell Vaibhav I will be late' -> 'I will be late'. The name is 1 or 2 words: keep whichever is the contact."""
    lead = _LEAD_EN.match(m)
    if not lead:
        return None
    words = lead.group("rest").split()
    for k in (2, 1):
        if len(words) > k and (not contact_name or _is_name(" ".join(words[:k]), contact_name)):
            return _THAT.sub("", " ".join(words[k:])).strip()
    return None
_TRAIL = re.compile(rf"\s+(?:(?:{_MSG_WORDS})\s+)?(?:{_VERBS})$", re.IGNORECASE)
_ONLY_COMMAND = re.compile(rf"^(?:(?:{_MSG_WORDS}|{_VERBS}|ki|कि|ko|को|to|a|the)\s*)+$", re.IGNORECASE)


def _is_name(text: str, contact_name: str | None) -> bool:
    """True when `text` is just the person's name (or a part of it)."""
    if not contact_name:
        return False
    return bool(match_names(text, [[contact_name]])) and len(normalize(text).split()) <= len(normalize(contact_name).split()) + 1


def clean_message(message: str | None, contact_name: str | None) -> str | None:
    """Removes the person and the command words; None when nothing is left to send."""
    if not message:
        return None
    m = clean(message)
    lead = _LEAD.match(m)
    if lead and (_is_name(lead.group("who"), contact_name) or not contact_name):
        m = m[lead.end():].strip()
    else:
        english = _strip_english_lead(m, contact_name)
        if english is not None:
            m = english
    m = _TRAIL.sub("", m).strip()
    if not m or _ONLY_COMMAND.match(m) or _is_name(m, contact_name):
        return None
    return m
