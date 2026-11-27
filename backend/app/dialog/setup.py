"""Voice-led first-time setup (design O2): language (tap) -> mic -> bike or car (voice) -> city (voice)
-> stay on top (app only) -> "सब तैयार!". Free rules only: no API call is needed to understand these answers.
"""
from __future__ import annotations

from ..nlu import rules
from ..nlu.text import normalize
from ..schemas import SetupAnswer, SetupResult

STEPS = [
    {"id": "language", "input": "tap", "question": {"hi": "नमस्ते! मैं DriveSafe हूँ। हिन्दी या English?",
                                                    "en": "Hello! I'm DriveSafe. Hindi or English?"},
     "chips": [{"value": "hi", "label": "हिन्दी"}, {"value": "en", "label": "English"}]},
    {"id": "mic", "input": "permission", "question": {"hi": "बोलकर बात करने के लिए माइक चालू कीजिए।",
                                                      "en": "Allow the mic so you can talk to me."}},
    {"id": "vehicle", "input": "voice", "question": {"hi": "आप क्या चलाते हैं? बाइक या कार?", "en": "Bike or car?"},
     "chips": [{"value": "bike", "label": "बाइक"}, {"value": "car", "label": "कार"}]},
    {"id": "city", "input": "voice", "question": {"hi": "आप किस शहर में हैं?", "en": "Which city are you in?"},
     "chips": [{"value": "Pune", "label": "पुणे"}, {"value": "Mumbai", "label": "मुंबई"}, {"value": "other", "label": "अन्य"}]},
    {"id": "overlay", "input": "permission", "platform": "android",
     "question": {"hi": "Maps और कॉल में भी आपके साथ रहूँ?", "en": "Stay with you on top of Maps and calls?"}},
    {"id": "done", "input": "none", "question": {"hi": "सब तैयार! स्विच ऑन कीजिए और बोलिए।", "en": "All set! Switch on and speak."}},
]

_LANG = {"hi": ["hi", "hindi", "हिन्दी", "हिंदी"], "en": ["en", "english", "इंग्लिश", "अंग्रेज़ी", "अंग्रेजी", "angrezi"]}
_VEHICLE = {
    "bike": ["bike", "motorbike", "motorcycle", "scooter", "scooty", "two wheeler", "activa", "बाइक", "स्कूटर", "स्कूटी",
             "मोटरसाइकिल", "दोपहिया"],
    "car": ["car", "cab", "taxi", "auto", "कार", "कैब", "टैक्सी", "ऑटो"],
}
_VEHICLE_LABEL = {"bike": {"hi": "बाइक", "en": "Bike"}, "car": {"hi": "कार", "en": "Car"}}
# city -> (Hindi label, other ways people say it)
CITIES: dict[str, tuple[str, list[str]]] = {
    "Pune": ("पुणे", ["pune", "poona", "puna", "पुणे", "पूना"]),
    "Mumbai": ("मुंबई", ["mumbai", "bombay", "मुंबई", "मुम्बई", "बॉम्बे"]),
    "Bengaluru": ("बेंगलुरु", ["bengaluru", "bangalore", "bengalore", "बेंगलुरु", "बैंगलोर", "बेंगलूरु"]),
    "Delhi": ("दिल्ली", ["delhi", "new delhi", "dilli", "दिल्ली", "नई दिल्ली"]),
    "Hyderabad": ("हैदराबाद", ["hyderabad", "हैदराबाद"]),
    "Chennai": ("चेन्नई", ["chennai", "madras", "चेन्नई", "मद्रास"]),
    "Kolkata": ("कोलकाता", ["kolkata", "calcutta", "कोलकाता", "कलकत्ता"]),
    "Ahmedabad": ("अहमदाबाद", ["ahmedabad", "अहमदाबाद"]),
    "Jaipur": ("जयपुर", ["jaipur", "जयपुर"]),
    "Lucknow": ("लखनऊ", ["lucknow", "लखनऊ"]),
    "Nagpur": ("नागपुर", ["nagpur", "नागपुर"]),
    "Nashik": ("नाशिक", ["nashik", "nasik", "नाशिक"]),
    "Indore": ("इंदौर", ["indore", "इंदौर"]),
    "Patna": ("पटना", ["patna", "पटना"]),
    "Madurai": ("मदुरै", ["madurai", "मदुरै"]),
    "Thane": ("ठाणे", ["thane", "ठाणे"]),
    "Noida": ("नोएडा", ["noida", "नोएडा"]),
    "Gurugram": ("गुरुग्राम", ["gurugram", "gurgaon", "गुरुग्राम", "गुड़गांव"]),
    "Chandigarh": ("चंडीगढ़", ["chandigarh", "चंडीगढ़"]),
    "Surat": ("सूरत", ["surat", "सूरत"]),
}
_OTHER = {"other", "anya", "अन्य", "dusra", "दूसरा"}
_RETRY = {"vehicle": {"hi": "बाइक या कार बोलिए।", "en": "Please say bike or car."},
          "city": {"hi": "शहर का नाम बोलिए।", "en": "Please say the name of your city."},
          "language": {"hi": "हिन्दी या English चुनिए।", "en": "Please choose Hindi or English."}}


def script(lang: str = "hi", platform: str = "android") -> list[dict]:
    """The setup chat, ready to render: one question per step in the rider's language, plus tap chips."""
    lang = "en" if lang == "en" else "hi"
    out = []
    for s in STEPS:
        if s.get("platform") and s["platform"] != platform:
            continue
        out.append({"id": s["id"], "input": s["input"], "question": s["question"][lang],
                    "question_en": s["question"]["en"], "chips": s.get("chips", [])})
    return out


def _has(text: str, words: list[str]) -> bool:
    p = f" {normalize(text)} "
    return any(f" {normalize(w)} " in p for w in words)


def answer(req: SetupAnswer, platform: str = "android") -> SetupResult:
    lang = "en" if req.lang == "en" else "hi"
    order = [s["id"] for s in script(lang, platform)]
    nxt = lambda step: order[order.index(step) + 1] if step in order and order.index(step) + 1 < len(order) else None  # noqa: E731
    question = {s["id"]: s["question"] for s in script(lang, platform)}
    text = req.text.strip()

    if req.step == "language":
        for code, words in _LANG.items():
            if _has(text, words):
                return SetupResult(step="language", ok=True, value=code, label="हिन्दी" if code == "hi" else "English",
                                   reply=question.get(nxt("language") or "", ""), next_step=nxt("language"))
    elif req.step == "vehicle":
        for v, words in _VEHICLE.items():
            if _has(text, words):
                return SetupResult(step="vehicle", ok=True, value=v, label=f"{_VEHICLE_LABEL[v][lang]} ✓",
                                   reply=question.get(nxt("vehicle") or "", ""), next_step=nxt("vehicle"))
    elif req.step == "city":
        if normalize(text) not in _OTHER:
            for city, (hi_label, words) in CITIES.items():
                if _has(text, words):
                    return SetupResult(step="city", ok=True, value=city,
                                       label=f"{hi_label if lang == 'hi' else city} ✓",
                                       reply=question.get(nxt("city") or "", ""), next_step=nxt("city"))
            place = rules.extract_place(text)  # any other town the rider names ("Satara")
            if place and 1 <= len(place.split()) <= 3 and not _has(place, sum((w for w in _VEHICLE.values()), [])):
                name = place.title() if place.isascii() else place
                return SetupResult(step="city", ok=True, value=name, label=f"{name} ✓",
                                   reply=question.get(nxt("city") or "", ""), next_step=nxt("city"))
    return SetupResult(step=req.step, ok=False, reply=_RETRY[req.step][lang], next_step=req.step)
