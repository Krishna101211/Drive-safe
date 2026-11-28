"""Rule-based understanding: free, instant, no API call.

Two jobs:
  1. control(): instant stop / cancel / repeat, before anything else (never waits for the AI model)
  2. understand(): a BACKUP for when the AI model is not available (no key, budget used, offline).
     It returns the same shape as the model (see nlu/llm.py):
     {"intent": ..., "destination": str|None, "origin": str|None, "mode": str|None, "query": str|None}
"""
from __future__ import annotations

from . import lexicon as L
from .text import clean, contains, normalize, pad

_END, _DRIVE, _CANCEL, _REPEAT = (L.norm_list(x) for x in (L.END, L.DRIVE, L.CANCEL, L.REPEAT))
_NAV, _CALL, _OPEN = (L.norm_list(x) for x in (L.NAV, L.CALL, L.OPEN))
_CUSTOMER, _WORK_APP, _HOME = (L.norm_list(x) for x in (L.CUSTOMER, L.WORK_APP, L.HOME))
_MAPS, _NEARBY, _SEARCH, _ON_WAY = (L.norm_list(x) for x in (L.MAPS, L.NEARBY, L.SEARCH, L.ON_THE_WAY))
_VIA = L.norm_list(L.VIA)
_PICKUP, _CHANGE, _SHOW, _TRAFFIC, _ETA = (L.norm_list(x) for x in (L.PICKUP, L.CHANGE, L.SHOW, L.TRAFFIC, L.ETA))
_AVOID_TOLLS, _AVOID_HIGHWAYS = L.norm_list(L.AVOID_TOLLS), L.norm_list(L.AVOID_HIGHWAYS)
_MESSAGE = L.norm_list(L.MESSAGE)
_TO_WORDS = {"ko", "को", "to"}
_CURRENT, _GREETING = L.norm_list(L.CURRENT_LOCATION), set(L.norm_list(L.GREETING))
_CONNECTORS = [tuple(c.split(" ")) for c in L.norm_list(L.CONNECTORS)]  # longest first
_VIA_AFTER = {"via", "through"}  # "Hinjewadi via Baner": stop comes AFTER
_VIA_BEFORE = [tuple(v.split(" ")) for v in L.norm_list(["hote hue", "hokar", "होते हुए", "होकर"])]  # stop comes BEFORE
# mode is detected from PHRASES only ("bike se", "by car", "पैदल"), so "Swargate bus stand" is not a bus ride
_MODES = {mode: L.norm_list([f"{pre} {w}" for w in words for pre in ("by", "on", "in")]
                            + [f"{w} {post}" for w in words for post in ("se", "से", "par", "pe", "पर")]
                            + (["paidal", "पैदल", "walking", "on foot"] if mode == "walking" else []))
          for mode, words in L.MODE_WORDS.items()}
_APPS = {app: L.norm_list(words) for app, words in L.APP_NAMES.items()}
_YES, _NO_STRONG, _NO_WEAK = (set(L.norm_list(x)) for x in (L.YES, L.NO_STRONG, L.NO_WEAK))
_WAKE = L.norm_list(L.WAKE)
_HALLUCINATIONS = {normalize(h) for h in L.HALLUCINATIONS}

# Everything that is NOT part of a place name. yes/no too: "haan, Shivajinagar chalo" -> "Shivajinagar".
_YES_NO_DROP = [w for w in L.YES + L.NO_STRONG + L.NO_WEAK if w not in {"right", "correct", "sure"}]
_DROP_PHRASES = L.norm_list(L.NAV + L.CALL + L.OPEN + L.CANCEL + L.CUSTOMER + L.WORK_APP + L.FILLERS + _YES_NO_DROP
                            + L.MAPS + L.NEARBY + L.SEARCH + L.MODE_PHRASES + L.CURRENT_LOCATION
                            + L.CONNECTORS + L.VIA + L.DISPLAY + L.ON_THE_WAY + L.CHANGE + L.SHOW + L.TRAFFIC
                            + L.ETA + L.AVOID_TOLLS + L.AVOID_HIGHWAYS)
_DROP_WORDS = {w for w in _DROP_PHRASES if " " not in w}
_MULTI = [tuple(p.split(" ")) for p in _DROP_PHRASES if " " in p]


def _any(padded: str, words) -> bool:
    return any(contains(padded, w) for w in words)


def is_hallucination(text: str) -> bool:
    return normalize(text) in _HALLUCINATIONS


def strip_wake(text: str) -> tuple[bool, str]:
    """'hey drive safe navigate home' -> (True, 'navigate home')."""
    n = normalize(text)
    for w in _WAKE:
        i = pad(n).find(f" {w} ")  # index in the padded string == start index of w in n
        if i != -1:
            rest = (n[:i] + " " + n[i + len(w):]).strip()
            return True, " ".join(rest.split())
    return False, n


def extract_place(text: str) -> str:
    """Leftover words after removing command words, fillers, travel mode and 'from here'. Original case kept.

    'mujhe bike se FC Road jana hai' -> 'FC Road'; 'शिवाजीनगर तक नेविगेट करो' -> 'शिवाजीनगर'
    """
    orig = clean(text).split(" ") if clean(text) else []
    low = [t.lower() for t in orig]
    drop = _multi_mask(low)
    words = [o for o, lw, d in zip(orig, low, drop) if not d and lw not in _DROP_WORDS]
    return " ".join(words).strip()


def _multi_mask(low: list[str]) -> list[bool]:
    """Marks words that belong to a multi-word command/filler phrase ('jana hai', 'bike se', 'from here')."""
    drop = [False] * len(low)
    for phrase in _MULTI:  # longest phrases first
        n = len(phrase)
        for i in range(len(low) - n + 1):
            if tuple(low[i:i + n]) == phrase:
                for j in range(i, i + n):
                    drop[j] = True
    return drop


def split_origin(text: str) -> tuple[str | None, str]:
    """'from Shivajinagar to Hinjewadi' / 'Shivajinagar से हिंजवडी' -> ('Shivajinagar', '<rest>').

    No origin (None) means: start from the current location. 'bike se', 'jaldi se', 'yahan se' are not origins.
    """
    orig = clean(text).split(" ") if clean(text) else []
    low = [t.lower() for t in orig]
    kept = [(o, lw) for o, lw, d in zip(orig, low, _multi_mask(low)) if not d]
    words = [lw for _, lw in kept]
    joined = lambda part: " ".join(o for o, _ in part)  # noqa: E731
    if "from" in words:
        i = words.index("from")
        j = next((k for k in range(i + 1, len(words)) if words[k] == "to"), None)
        if j is not None and extract_place(joined(kept[i + 1:j])):
            return extract_place(joined(kept[i + 1:j])), joined(kept[:i] + kept[j + 1:])
    for k, w in enumerate(words):
        if w in ("se", "से") and k > 0:
            left, right = extract_place(joined(kept[:k])), joined(kept[k + 1:])
            if left and extract_place(right):
                return left, right
    return None, text


def mentions_customer(text: str) -> bool:
    return _any(pad(normalize(text)), _CUSTOMER)


def mentions_pickup(text: str) -> bool:
    return _any(pad(normalize(text)), _PICKUP)


def avoid_list(text: str) -> list[str]:
    p = pad(normalize(text))
    return [name for name, words in (("tolls", _AVOID_TOLLS), ("highways", _AVOID_HIGHWAYS)) if _any(p, words)]


def is_home(place: str) -> bool:
    n = normalize(place)
    return bool(n) and n in _HOME


def is_current_location(place: str | None) -> bool:
    n = normalize(place or "")
    return not n or n in _CURRENT or n in {"current", "here", "yahan", "यहाँ", "यहां", "meri location", "मेरी लोकेशन"}


def detect_mode(text: str) -> str | None:
    p = pad(normalize(text))
    for mode, words in _MODES.items():
        if _any(p, words):
            return mode
    return None


def strip_yes_no(text: str) -> str:
    """'nahi, Koregaon Park' -> 'Koregaon Park' (so a correction after 'no' is not lost)."""
    keep = [w for w in clean(text).split(" ") if normalize(w) not in (_YES | _NO_STRONG | _NO_WEAK)]
    return " ".join(keep).strip()


def contact_and_message(text: str) -> tuple[str | None, str | None]:
    """'customer ko bolo 5 minute mein aa raha hoon' -> ('customer', '5 minute mein aa raha hoon').
    'रमेश को कॉल करो' -> ('रमेश', None)."""
    orig = clean(text).split(" ") if clean(text) else []
    low = [t.lower() for t in orig]
    if _any(pad(" ".join(low)), _CUSTOMER):
        contact = "customer"
    else:
        k = next((i for i, w in enumerate(low) if w in _TO_WORDS), None)
        contact = extract_place(" ".join(orig[:k])) if k else None
    # the message: words after the message verb (or after "ki"/"कि"), without the person and verbs
    verb_at = next((i for i, w in enumerate(low) if w in {"bolo", "बोलो", "bata", "बता", "keh", "kah", "कह", "likho",
                                                          "लिखो", "bhejo", "भेजो", "tell", "inform"}), None)
    ki_at = next((i for i, w in enumerate(low) if w in {"ki", "कि", "that"}), None)
    start = (ki_at + 1) if ki_at is not None else ((verb_at + 1) if verb_at is not None else None)
    msg_words = orig[start:] if start is not None else []
    if not msg_words and verb_at is not None:  # "Ramesh ko 5 minute mein aa raha hoon bolo"
        k = next((i for i, w in enumerate(low) if w in _TO_WORDS), -1)
        msg_words = orig[k + 1:verb_at]
    drop = {"do", "दो", "ko", "को", "message", "msg", "telegram", "मैसेज", "टेलीग्राम", "bhejo", "भेजो", "karo", "करो"}
    msg = " ".join(w for w in msg_words if w.lower() not in drop).strip()
    return contact or None, msg or None


def parse_yes_no(text: str) -> str | None:
    toks = normalize(text).split(" ") if normalize(text) else []
    padded = pad(" ".join(toks))
    if any(contains(padded, w) for w in _NO_STRONG):
        return "no"
    if any(contains(padded, w) for w in _YES):
        return "yes"
    if toks and toks[0] in _NO_WEAK:
        return "no"
    return None


def control(text: str) -> str | None:
    """Instant commands that never wait for the AI model: 'end' | 'repeat' | 'cancel' | None."""
    p = pad(normalize(text))
    if _any(p, _DRIVE) and _any(p, _END):
        return "end"
    if _any(p, _REPEAT):
        return "repeat"
    if _any(p, _CANCEL):
        return "cancel"
    return None


def _u(intent: str, **slots) -> dict:
    return {"intent": intent, "destination": slots.get("destination"), "origin": slots.get("origin"),
            "mode": slots.get("mode"), "query": slots.get("query"), "stops": list(slots.get("stops") or []),
            "avoid": list(slots.get("avoid") or []), "contact": slots.get("contact"), "message": slots.get("message")}


def split_clauses(text: str) -> list[str]:
    """'open maps and show route to Hinjewadi' -> ['open maps', 'show route to Hinjewadi']."""
    orig = clean(text).split(" ") if clean(text) else []
    low = [t.lower() for t in orig]
    clauses, cur, i = [], [], 0
    while i < len(low):
        hit = next((c for c in _CONNECTORS if tuple(low[i:i + len(c)]) == c), None)
        if hit:
            if cur:
                clauses.append(" ".join(cur))
            cur, i = [], i + len(hit)
            continue
        cur.append(orig[i])
        i += 1
    if cur:
        clauses.append(" ".join(cur))
    return clauses


def split_via(text: str) -> tuple[list[str], str]:
    """'Hinjewadi via Baner' / 'Baner hote hue Hinjewadi' -> (['Baner'], 'Hinjewadi')."""
    orig = clean(text).split(" ") if clean(text) else []
    low = [t.lower() for t in orig]
    for k, w in enumerate(low):
        if w in _VIA_AFTER:
            stop = extract_place(" ".join(orig[k + 1:]))
            return ([stop] if stop else []), " ".join(orig[:k])
    for k in range(len(low)):
        for v in _VIA_BEFORE:
            if tuple(low[k:k + len(v)]) == v:
                stop = extract_place(" ".join(orig[:k]))
                return ([stop] if stop else []), " ".join(orig[k + len(v):])
    return [], text


def understand(text: str, asked: str = "request") -> dict:
    """Backup understanding (no AI model). asked = what DriveSafe just asked: request | destination | query.

    Several instructions in one sentence are understood one by one and combined into ONE Maps action:
    'maps kholo aur Hinjewadi ka rasta dikhao' -> route to Hinjewadi;
    'pehle petrol pump phir Hinjewadi' -> route to Hinjewadi with a petrol pump stop on the way.
    """
    s = normalize(text)
    if not s or is_hallucination(s):
        return _u("unknown")
    ctl = control(text)
    if ctl:
        return _u(ctl)
    clauses = split_clauses(text)
    if len(clauses) <= 1:
        return _one(text, asked)
    each = asked if asked == "query" else "destination"  # inside a list, a bare place is a place to go
    return combine([_one(c, each) for c in clauses])


def combine(parts: list[dict]) -> dict:
    """Many understood instructions -> the single most complete request."""
    points: list[tuple[str, str]] = []  # (value, "place" | "kind") in the order they were said
    origin = mode = None
    avoid: list[str] = sorted({a for u in parts for a in u.get("avoid") or []})
    special = next((u for u in parts if u["intent"] in ("show_place", "traffic", "route_info", "change_destination")), None)
    if special and not any(u["intent"] == "directions" for u in parts):
        return special  # "Swargate kahan hai aur kitna door hai" -> the first special request
    has_route = has_open = False
    others = []
    for u in parts:
        origin, mode = origin or u.get("origin"), mode or u.get("mode")
        if u["intent"] in ("directions", "change_destination"):
            has_route = True
            points += [(st, "place") for st in u.get("stops", [])]
            if u.get("destination"):
                points.append((u["destination"], "place"))
        elif u["intent"] == "search_nearby" and u.get("query"):
            points.append((u["query"], "kind"))
        elif u["intent"] == "open_maps":
            has_open = True
        elif u["intent"] not in ("unknown", "greeting", "yes", "no"):
            others.append(u)
    places = [v for v, k in points if k == "place"]
    if has_route or len(places) > 0:
        if not places:  # "petrol pump bhi dikhao aur chalo" -> still need where to
            return _u("directions", origin=origin, mode=mode, stops=[v for v, _ in points][:3], avoid=avoid)
        dest = places[-1]  # the last named place is where the rider is going
        stops = [v for v, k in points if not (k == "place" and v == dest)]
        intent = "change_destination" if any(u["intent"] == "change_destination" for u in parts) else "directions"
        return _u(intent, destination=dest, origin=origin, mode=mode, stops=stops[:3], avoid=avoid)
    kinds = [v for v, k in points if k == "kind"]
    if kinds:
        return _u("search_nearby", query=kinds[0])
    if has_open:
        return _u("open_maps")
    return others[0] if others else _u("unknown")


def _one(text: str, asked: str) -> dict:
    """One instruction."""
    s = normalize(text)
    if not s:
        return _u("unknown")
    p = pad(s)
    ctl = control(text)
    if ctl:
        return _u(ctl)
    mode = detect_mode(text)
    place = extract_place(text)
    avoid = avoid_list(text)

    if _any(p, _TRAFFIC):  # "aage traffic kaisa hai", "Hinjewadi road pe traffic hai kya"
        return _u("traffic", destination=place or None)
    if _any(p, _ETA):  # "Hinjewadi kitna door hai", "kitna time lagega"
        return _u("route_info", destination=place or None, mode=mode)
    if _any(p, _CHANGE):  # "destination badlo, Wakad chalo"
        return _u("change_destination", destination=place or None, mode=mode, avoid=avoid)
    words = s.split()
    for k, w in enumerate(words):  # "Hinjewadi nahi, Wakad chalo" / "nahi, Wakad": the place after "no" is the new one
        if w in _NO_STRONG and k < len(words) - 1:
            new_place = extract_place(" ".join(clean(text).split(" ")[k + 1:]))
            if new_place:
                return _u("change_destination", destination=new_place, mode=mode, avoid=avoid)

    # "paas mein petrol pump dikhao" / "nearest hospital" / "raste mein petrol pump" / answer to "what to find?"
    if _any(p, _NEARBY) or _any(p, _SEARCH) or _any(p, _ON_WAY) or asked == "query":
        return _u("search_nearby", query=place or None) if place or asked != "query" else _u("unknown")

    for app, words in _APPS.items():  # "swiggy kholo" (v3)
        if _any(p, words) and (_any(p, _OPEN) or not _any(p, _CALL + _NAV)):
            return _u("open_app")
    if _any(p, _CALL) or asked == "who":  # "रमेश को कॉल करो", "customer ko phone karo" (v2)
        contact, _ = contact_and_message(text)
        if not contact:
            name = extract_place(text)
            contact = name or None
        if _any(p, _MESSAGE) and not _any(p, _CALL):
            pass
        else:
            return _u("call", contact=contact)
    if _any(p, _MESSAGE) or asked == "message":  # "customer ko bolo 5 minute mein aa raha hoon" (v2)
        contact, msg = contact_and_message(text)
        if asked == "message" and not msg:
            msg = text.strip()
        return _u("message", contact=contact, message=msg)

    if _any(p, _MAPS) and not place and not _any(p, _NAV):  # "maps kholo"
        return _u("open_maps")
    if _any(p, _SHOW) and not _any(p, _NAV) and place:  # "Phoenix Mall dikhao", "Swargate kahan hai"
        return _u("show_place", destination=place)
    if _any(p, _PICKUP) and (_any(p, _NAV) or asked == "destination" or not place.replace("pickup", "").strip()):
        return _u("directions", destination="pickup", mode=mode, avoid=avoid)
    if _any(p, _CUSTOMER) and (_any(p, _NAV) or asked == "destination"):
        return _u("directions", destination="customer", mode=mode, avoid=avoid)
    origin, rest = split_origin(text)  # "Shivajinagar se Swargate" / "from A to B" needs no command word
    if origin and extract_place(rest):
        return _u("directions", destination=extract_place(rest), origin=origin, mode=mode, avoid=avoid)
    if _any(p, _NAV) or _any(p, _VIA) or (_any(p, _MAPS) and place) or asked == "destination" or is_home(s):
        if not place and not _any(p, _NAV + _VIA):
            return _u("unknown")
        origin, rest = split_origin(text)
        stops, rest = split_via(rest)
        return _u("directions", destination=extract_place(rest) or None, origin=origin, mode=mode, stops=stops,
                  avoid=avoid)
    if _any(p, _MAPS):  # "maps kholo" with no place
        return _u("open_maps")
    if _any(p, _OPEN) and _any(p, _WORK_APP):
        return _u("open_app")

    yn = parse_yes_no(text)
    if yn:
        return _u(yn)
    if set(s.split()) <= (_GREETING | {"drive", "safe", "ड्राइव", "सेफ", "ji", "जी"}):
        return _u("greeting")
    return _u("unknown")


_EN = {"the", "to", "me", "take", "go", "call", "open", "show", "where", "is", "my", "near", "please", "want", "i", "and",
       "how", "far", "what", "find", "route", "send", "tell", "that", "am", "minutes", "minute", "away", "navigate", "via",
       "from", "by", "bike", "car", "nearest", "traffic", "ahead", "home", "customer", "maps", "message", "directions",
       "can", "you", "will", "it", "take", "much", "time", "long", "for", "a", "an", "of", "on", "in", "with", "drive"}
_HINGLISH = {"ko", "ka", "ki", "ke", "hai", "hain", "jana", "jaana", "chalo", "karo", "kar", "mujhe", "muze", "kya", "se",
             "mein", "me", "bhai", "aur", "nahi", "haan", "le", "batao", "dikhao", "bolo", "kholo", "tak", "wala", "wale",
             "kahan", "kitna", "door", "raasta", "rasta", "phir", "pehle", "jaldi", "hoon", "raha", "rahi", "gaya", "do"}


def detect_lang(text: str) -> str | None:
    """'en' / 'hi' from the words themselves, or None when unsure (short answers like 'ok', 'हाँ' -> None).
    Used when the speech engine did not tell us the language (browser engine, typed text)."""
    words = normalize(text).split()
    if not words:
        return None
    if any("\u0900" <= ch <= "\u097f" for ch in text):
        return "hi"
    en = sum(w in _EN for w in words)
    hi = sum(w in _HINGLISH for w in words)
    if hi >= 1 and hi >= en:
        return "hi"
    if en >= 2 and en > hi:
        return "en"
    return None


# ---------------- v3: book a ride ("Uber se Shivajinagar chalo", "cab book karo Hinjewadi ke liye") ----------------
_RIDE = L.norm_list(L.RIDE)
_RIDE_APPS = {app: L.norm_list(words) for app, words in L.RIDE_APPS.items()}
_RIDE_WORDS = {w for phrase in L.RIDE + [x for ws in L.RIDE_APPS.values() for x in ws] for w in normalize(phrase).split()}
_RIDE_GLUE = {"se", "से", "ke", "के", "liye", "लिए", "par", "पर", "tak", "तक", "karo", "करो", "kar", "कर", "do", "दो",
              "bulao", "बुलाओ", "book", "बुक", "kholo", "खोलो", "open", "with", "by", "on", "in", "me", "mein", "में",
              # verb forms speech-to-text keeps: "शिवाजी नगर जाने के लिए" -> "शिवाजी नगर"
              "jaane", "jane", "jaana", "jana", "jaa", "ja", "जाने", "जाना", "जा", "hai", "है", "chalo", "चलो",
              "chaliye", "चलिए", "pahunchna", "पहुँचना", "पहुंचना", "want", "go", "going", "need", "chahiye", "चाहिए"}


def ride_request(text: str) -> dict | None:
    """{'app': 'uber' | 'ola' | 'rapido' | None, 'destination': str | None} when the rider wants a cab, else None.

    Only explicit cab words count ("cab", "taxi", "Uber", "ride book karo"), so "bike se Hinjewadi" stays a route.
    """
    p = pad(normalize(text))
    if not _any(p, _RIDE):
        return None
    app = next((a for a, words in _RIDE_APPS.items() if _any(p, words)), None)
    rest = " ".join(w for w in clean(text).split() if w.lower() not in _RIDE_WORDS | _RIDE_GLUE)
    dest = extract_place(rest) if rest else ""
    return {"app": app, "destination": dest or None}
