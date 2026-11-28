"""Word lists for Hindi (Devanagari), Hinglish (Roman Hindi) and English.

Adding a way of saying something = adding words here. All lists are merged across languages,
because riders mix them freely ("customer ke paas le chalo", "कस्टमर तक navigate करो").
"""
from __future__ import annotations

from .text import normalize

END = ["end", "stop", "finish", "exit", "quit", "band", "band karo", "khatam", "khatm",
       "बंद", "खत्म", "ख़त्म", "समाप्त"]
DRIVE = ["drive", "driving", "drive mode", "ड्राइव", "ड्राईव", "draiv"]

CANCEL = ["cancel", "never mind", "nevermind", "stop", "rehne do", "rehne de", "chhodo", "chodo",
          "ruko", "radd", "radd karo", "cancel karo", "रद्द", "कैंसल", "रुको", "छोड़ो", "छोडो", "रहने दो"]

REPEAT = ["repeat", "say again", "once more", "again", "dobara", "dubara", "phir se", "fir se",
          "kya kaha", "kya bola", "दोबारा", "फिर से", "फिरसे", "रिपीट", "क्या कहा", "क्या बोला"]

NAV = ["navigate", "navigation", "navigating", "directions", "direction", "route", "take me",
       "drive to", "go to", "go", "le chalo", "le chalna", "chalo", "chaliye", "chalna", "chalna hai",
       "jana hai", "jaana hai", "jana", "jaana", "jao", "jaao", "pahunchna", "pahuchna", "pahunchao",
       "pahuchao", "rasta", "raasta", "rasta batao", "raasta batao", "raasta dikhao", "rasta dikhao",
       "नेविगेट", "नेविगेशन", "रास्ता", "रूट", "ले चलो", "चलो", "चलिए", "चलें", "चलना", "चलना है",
       "जाना है", "जाना", "जाओ", "पहुँचना", "पहुंचना", "पहुँचाओ", "पहुंचाओ", "लोकेशन", "location"]

CALL = ["call", "phone", "dial", "ring", "कॉल", "काल", "फोन", "फ़ोन", "baat karao", "baat karni",
        "बात करा", "बात कर"]

OPEN = ["open", "launch", "start", "kholo", "khol", "khol do", "chalu", "chalu karo", "shuru karo",
        "खोलो", "खोलिए", "खोल", "ओपन", "चालू", "शुरू करो"]

CUSTOMER = ["customer", "client", "grahak", "custmer", "costumer", "customer ke", "कस्टमर", "ग्राहक",
            "क्लाइंट", "drop", "drop location", "drop point", "delivery location", "delivery address", "ड्रॉप",
            "डिलीवरी लोकेशन"]

WORK_APP = ["delivery app", "work app", "my app", "delivery wala app", "kaam wala app", "डिलीवरी ऐप",
            "डिलीवरी एप", "मेरा ऐप", "मेरा एप", "काम वाला ऐप"]

APP_NAMES: dict[str, list[str]] = {
    "swiggy": ["swiggy", "स्विगी"],
    "zomato": ["zomato", "ज़ोमैटो", "जोमैटो"],
    "uber": ["uber", "उबर"],
    "ola": ["ola", "ओला"],
    "rapido": ["rapido", "रैपिडो", "रेपिडो"],
}

HOME = ["home", "ghar", "gharr", "apne ghar", "mere ghar", "घर", "अपने घर", "मेरे घर"]

# Words that carry no place information. Removed when extracting a destination.
FILLERS = ["to", "the", "a", "an", "my", "me", "please", "plz", "for", "towards", "at", "is", "of", "and",
           # common spellings of "mujhe/hume" in Roman Hindi ("muze swargate jana")
           "instead", "please do", "muze", "muje", "mujhko", "mereko", "humko", "hamko", "hame", "hamein", "lena", "लेना", "kya", "क्या", "lagega", "lagegi", "lagta", "hoga", "hogi", "लगेगा", "लगेगी", "होगा",
           "kaisa", "kaisi", "कैसा", "कैसी", "aage", "आगे", "rasta", "raasta", "रास्ता",
           "now", "near", "want", "i", "i want", "we", "let's", "lets", "can", "you", "drive", "safe",
           "ko", "tak", "ka", "ki", "ke", "se", "mujhe", "hume", "humein", "karo", "kar", "do", "dijiye",
           "kijiye", "hai", "hain", "ab", "abhi", "ji", "jee", "hey", "arre", "are", "bhai", "bhaiya",
           "yaar", "jaldi", "jaldi se", "zara", "jara", "woh", "wo", "vo", "yeh", "ye", "wala", "wale",
           "wali", "paas", "pe", "par", "mein", "me", "hoon", "hu", "na", "location",
           "को", "तक", "का", "की", "के", "से", "मुझे", "हमें", "करो", "कर", "दो", "दीजिए", "कीजिए", "है",
           "हैं", "अब", "अभी", "जी", "हे", "अरे", "भाई", "भैया", "यार", "जल्दी", "ज़रा", "जरा", "वो", "वह",
           "ये", "यह", "वाला", "वाले", "वाली", "पास", "पे", "पर", "में", "हूँ", "हूं", "ना", "लोकेशन",
           "ड्राइव", "सेफ", "batao", "bataiye", "dikhao", "बताओ", "बताइए", "बताना", "दिखाओ", "दिखाइए",
           # position words: "Starbucks ke saamne" -> "Starbucks" is what Maps needs
           "saamne", "samne", "सामने", "peeche", "pichhe", "piche", "पीछे", "opposite", "behind", "next", "beside",
           # thinking noises: never a place
           "hmm", "hm", "umm", "um", "uh", "ah", "oh", "acha", "accha", "achha", "अच्छा", "हम्म", "उम्म"]

# Yes / no for confirmations. "ना" is weak: "चलो ना" means "come on", so it only counts at the start.
YES = ["हाँ", "हां", "हा", "हाँजी", "हांजी", "जी हाँ", "haan", "haa", "han", "ha", "haanji", "hanji",
       "yes", "yeah", "yep", "yup", "sure", "correct", "right", "ok", "okay", "theek", "thik",
       "ठीक", "सही", "sahi", "चलो", "chalo", "बिल्कुल", "bilkul", "jee haan"]
NO_STRONG = ["नहीं", "नही", "nahi", "nahin", "nai", "no", "nope", "galat", "गलत", "mat", "मत", "wrong"]
NO_WEAK = ["ना", "na"]

# ---------- v1 voice search ----------
MAPS = ["maps", "map", "google maps", "google map", "gmaps", "naksha", "मैप", "मैप्स", "गूगल मैप", "गूगल मैप्स",
        "नक्शा"]

# "near me": the rider wants a KIND of place around them (petrol pump, hospital...)
NEARBY = ["near me", "nearby", "nearest", "around me", "close to me", "paas mein", "paas me", "aas paas", "aaspaas",
          "najdeek", "nazdeek", "najdeeki", "sabse paas", "आस पास", "आसपास", "पास में", "नजदीक", "नजदीकी", "सबसे पास"]
SEARCH = ["search", "find", "look for", "dhundo", "dhoondo", "dhundho", "dhoondho", "khojo", "ढूँढो", "ढूंढो",
          "खोजो", "सर्च"]

# How the rider travels. Only these PHRASES are removed from a place ("Swargate bus stand" keeps "bus").
MODE_WORDS: dict[str, list[str]] = {
    "two_wheeler": ["bike", "motorbike", "motorcycle", "scooter", "scooty", "two wheeler", "activa", "बाइक",
                    "मोटरसाइकिल", "स्कूटर", "स्कूटी"],
    "driving": ["car", "cab", "taxi", "auto", "कार", "कैब", "टैक्सी", "ऑटो"],
    "walking": ["walk", "walking", "paidal", "on foot", "पैदल"],
    "transit": ["bus", "metro", "train", "local", "बस", "मेट्रो", "ट्रेन"],
}
MODE_PHRASES = [f"{pre} {w}" for ws in MODE_WORDS.values() for w in ws for pre in ("by", "on", "in")] + \
               [f"{w} {post}" for ws in MODE_WORDS.values() for w in ws for post in ("se", "से", "par", "pe", "पर")] + \
               ["paidal", "पैदल", "walking", "on foot"]

# "from where I am": origin = current location (Google Maps' default)
CURRENT_LOCATION = ["from current location", "from my location", "from here", "current location se",
                    "current location", "my current location", "my location", "yahan se", "yahin se", "idhar se",
                    "meri location se", "यहाँ से", "यहां से", "यहीं से", "मेरी लोकेशन से", "करंट लोकेशन से",
                    "करंट लोकेशन"]

GREETING = ["hello", "hi", "hey", "namaste", "namaskar", "helo", "हेलो", "हाय", "नमस्ते", "नमस्कार"]

# ---------- several instructions in one sentence ----------
# Split points between instructions: "open maps AND show route to Hinjewadi", "pehle Baner PHIR Hinjewadi"
CONNECTORS = ["and then", "and", "then", "after that", "aur", "aur phir", "phir", "fir", "uske baad", "iske baad",
              "और", "और फिर", "फिर", "उसके बाद", "इसके बाद", "pehle", "पहले", "first"]
# "Hinjewadi via Baner" / "Baner hote hue Hinjewadi": the part after VIA / before HOTE HUE is a stop on the way
VIA = ["via", "through", "hote hue", "hokar", "होते हुए", "होकर"]
# ---------- v2: messages (Telegram, SMS fallback) ----------
MESSAGE = ["message", "msg", "text", "telegram", "whatsapp", "tell", "inform", "bolo", "bol do", "bata do", "batao ki", "keh do",
           "kah do", "message bhejo", "message karo", "msg karo", "मैसेज", "टेलीग्राम", "बोलो", "बोल दो", "बता दो",
           "कह दो", "मैसेज भेजो", "मैसेज करो"]

# ---------- the order (demo now; real orders in v3) ----------
PICKUP = ["pickup", "pick up", "pickup location", "pickup point", "restaurant", "store", "पिकअप", "रेस्टोरेंट"]
# "drop" = the customer of the current order (see CUSTOMER)
DROP = ["drop", "drop location", "drop point", "delivery location", "delivery address", "ड्रॉप", "डिलीवरी लोकेशन"]

# ---------- change the route mid-ride ----------
CHANGE = ["destination badlo", "destination change", "change destination", "change the destination", "change route",
          "route badlo", "route change karo", "rasta badlo", "raasta badlo", "jagah badlo", "dusri jagah",
          "new destination", "मंजिल बदलो", "रास्ता बदलो", "जगह बदलो", "दूसरी जगह", "डेस्टिनेशन बदलो"]

# ---------- show a place on the map (no navigation) ----------
SHOW = ["kahan hai", "kaha hai", "kidhar hai", "where is", "show me", "dikhao", "dikhaao", "map pe dikhao",
        "map par dikhao", "कहाँ है", "कहां है", "किधर है", "दिखाओ", "दिखाइए", "मैप पर दिखाओ"]

# ---------- traffic / how far / avoid ----------
TRAFFIC = ["traffic", "jam", "traffic jam", "ट्रैफिक", "ट्रैफ़िक", "जाम"]
ETA = ["kitna door", "kitni door", "kitna dur", "kitni dur", "kitna time", "kitni der", "kitna samay", "kitne minute",
       "how far", "how long", "distance", "kab tak pahunch", "कितना दूर", "कितनी दूर", "कितना टाइम", "कितना समय",
       "कितनी देर", "कितने मिनट"]
AVOID_TOLLS = ["toll mat lena", "toll mat lo", "toll avoid karo", "toll avoid", "avoid toll", "avoid tolls",
               "without toll", "bina toll", "no toll", "no tolls", "toll free", "toll nahi", "toll wala nahi",
               "टोल मत लेना", "टोल मत लो", "बिना टोल", "टोल नहीं", "टोल अवॉइड"]
AVOID_HIGHWAYS = ["highway mat lena", "highway mat lo", "highway avoid karo", "highway avoid", "avoid highway",
                  "avoid highways", "without highway", "bina highway", "no highway", "highway nahi",
                  "हाईवे मत लेना", "हाईवे मत लो", "बिना हाईवे", "हाईवे नहीं"]

# "raste mein petrol pump": a KIND of place to stop at on the way (becomes a stop, not the destination)
ON_THE_WAY = ["raste mein", "raste me", "raste main", "on the way", "on my way", "beech mein", "रास्ते में", "बीच में"]
# Words that only describe what to show, never part of a place
DISPLAY = ["show", "show me", "the route", "route to", "towards", "toward", "ki taraf", "ki or", "की तरफ", "की ओर",
           "dikha", "dikha do", "दिखा", "दिखा दो", "raste mein", "raste me", "on the way", "रास्ते में", "beech mein",
           "बीच में", "ruk", "rukna", "रुकना"]

WAKE = ["hey drive safe", "hey drivesafe", "hi drive safe", "हे ड्राइव सेफ", "हे ड्राइवसेफ", "हे ड्राईव सेफ",
        "हे ड्राइव सेव", "hey drive save"]

# Transcripts that speech models invent from noise or silence. Treated as "heard nothing".
HALLUCINATIONS = {"thank you", "thanks for watching", "thank you for watching", "you", "bye", "subscribe",
                  "धन्यवाद", "शुक्रिया", "सब्सक्राइब", "please subscribe", "music"}


def norm_list(words: list[str]) -> list[str]:
    return sorted({normalize(w) for w in words if normalize(w)}, key=len, reverse=True)

# v3: book a ride. The cab app opens with the drop filled in; the rider taps Confirm in that app.
RIDE = ["cab", "cabs", "taxi", "कैब", "टैक्सी", "ride book", "book a ride", "book ride", "book a cab", "book cab",
        "cab book", "cab bulao", "cab bula do", "taxi bulao", "auto book", "auto bulao", "auto bula do", "ऑटो बुक",
        "ऑटो बुलाओ", "कैब बुक", "कैब बुलाओ", "गाड़ी बुक", "गाड़ी बुलाओ", "gaadi book", "gadi book", "ride",
        "uber", "उबर", "ola", "ओला", "rapido", "रैपिडो", "रेपिडो", "book karo", "बुक करो", "book kar do", "बुक कर दो"]
RIDE_APPS = {"uber": ["uber", "उबर"], "ola": ["ola", "ओला"], "rapido": ["rapido", "रैपिडो", "रेपिडो"]}
