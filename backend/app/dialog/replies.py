"""Everything DriveSafe says and shows: short, the same words every time (low digital literacy), place filled in.

The AI model only UNDERSTANDS; these sentences are what DriveSafe SAYS. Fixed sentences are voiced once by
Sarvam and then replayed from the cache for free. Hinglish mixes Devanagari + English words so the voice reads both.
Screen labels follow design/DESIGN_RULES.md: Hindi first, English second ("सुन रहा हूँ · Listening").
"""
from __future__ import annotations

REPLIES: dict[str, dict[str, str]] = {
    # ---- questions (one at a time) ----
    "askWhat": {"hi": "बताइए, क्या करना है?", "en": "Tell me, what do you need?", "hinglish": "बताइए, क्या help चाहिए?"},
    "askDest": {"hi": "कहाँ जाना है?", "en": "Where do you want to go?", "hinglish": "कहाँ जाना है?"},
    "askNewDest": {"hi": "ठीक है, नई जगह बताइए।", "en": "Okay, tell me the new place.", "hinglish": "ठीक है, नई जगह बताइए।"},
    "askPlace": {"hi": "कौन सी जगह दिखाऊँ?", "en": "Which place should I show?", "hinglish": "कौन सी जगह दिखाऊँ?"},
    "askQuery": {"hi": "क्या ढूँढना है? जैसे पेट्रोल पंप।", "en": "What should I find? For example, a petrol pump.",
                 "hinglish": "क्या search करना है? जैसे petrol pump।"},
    "askWhoCall": {"hi": "किसे कॉल करूँ?", "en": "Whom should I call?", "hinglish": "किसे call करूँ?"},
    "askWhoMsg": {"hi": "किसे मैसेज भेजूँ?", "en": "Whom should I message?", "hinglish": "किसे message भेजूँ?"},
    "askMessage": {"hi": "क्या लिखूँ?", "en": "What should I write?", "hinglish": "क्या लिखूँ?"},
    "askWhich": {"hi": "कौन से: {names}?", "en": "Which one: {names}?", "hinglish": "कौन से: {names}?"},
    # ---- yes / no cards (design rule 6: never act without a हाँ) ----
    "confirmRoute": {"hi": "{place} चलें?", "en": "Go to {place}?", "hinglish": "{place} चलें?"},
    "confirmRouteVia": {"hi": "{stops} होते हुए {place} चलें?", "en": "Go to {place} via {stops}?",
                        "hinglish": "{stops} होते हुए {place} चलें?"},
    "confirmRouteFrom": {"hi": "{origin} से {place} चलें?", "en": "Go from {origin} to {place}?",
                         "hinglish": "{origin} से {place} चलें?"},
    "confirmChange": {"hi": "अब {place} चलें?", "en": "Go to {place} instead?", "hinglish": "अब {place} चलें?"},
    "confirmCall": {"hi": "{name} को कॉल करूँ?", "en": "Call {name}?", "hinglish": "{name} को call करूँ?"},
    "confirmMessage": {"hi": "{name} को भेजूँ: “{message}”?", "en": "Send to {name}: “{message}”?",
                       "hinglish": "{name} को भेजूँ: “{message}”?"},
    # ---- actions ----
    "routeStart": {"hi": "{place} का रास्ता शुरू कर रहा हूँ।", "en": "Starting the route to {place}.",
                   "hinglish": "{place} का route शुरू कर रहा हूँ।"},
    "routeVia": {"hi": "{stops} होते हुए {place} का रास्ता शुरू कर रहा हूँ।", "en": "Starting the route to {place} via {stops}.",
                 "hinglish": "{stops} होते हुए {place} का route शुरू कर रहा हूँ।"},
    "routeChanged": {"hi": "ठीक है, अब {place} का रास्ता शुरू कर रहा हूँ।", "en": "Okay, now starting the route to {place}.",
                     "hinglish": "ठीक है, अब {place} का route शुरू कर रहा हूँ।"},
    "routeAvoid": {"hi": "{avoid} से बचते हुए {place} का रास्ता शुरू कर रहा हूँ।",
                   "en": "Starting the route to {place}, avoiding {avoid}.",
                   "hinglish": "{avoid} avoid करके {place} का route शुरू कर रहा हूँ।"},
    "routeAvoidWeb": {"hi": "{place} का रास्ता खोल रहा हूँ। {avoid} से बचने के लिए मैप में रूट ऑप्शन चुनिए।",
                      "en": "Opening the route to {place}. To avoid {avoid}, choose it in the Maps route options.",
                      "hinglish": "{place} का route खोल रहा हूँ। {avoid} avoid करने के लिए Maps में route options चुनिए।"},
    "routeFrom": {"hi": "{origin} से {place} का रास्ता दिखा रहा हूँ।", "en": "Showing the route from {origin} to {place}.",
                  "hinglish": "{origin} से {place} का route दिखा रहा हूँ।"},
    "mapsOpened": {"hi": "गूगल मैप्स खोल दिया। कहीं जाना हो तो जगह बोलिए।",
                   "en": "Google Maps is open. Say a place if you want to go somewhere.",
                   "hinglish": "Google Maps खोल दिया। कहीं जाना हो तो जगह बोलिए।"},
    "searching": {"hi": "आस-पास {query} दिखा रहा हूँ।", "en": "Showing {query} near you.",
                  "hinglish": "आस-पास {query} दिखा रहा हूँ।"},
    "showPlace": {"hi": "{place} मैप पर दिखा रहा हूँ।", "en": "Showing {place} on the map.",
                  "hinglish": "{place} map पर दिखा रहा हूँ।"},
    "trafficHere": {"hi": "आस-पास का ट्रैफ़िक मैप पर दिखा रहा हूँ।", "en": "Showing the traffic around you on the map.",
                    "hinglish": "आस-पास का traffic map पर दिखा रहा हूँ।"},
    "trafficTo": {"hi": "{place} तक का ट्रैफ़िक मैप पर दिखा रहा हूँ।", "en": "Showing the traffic on the way to {place}.",
                  "hinglish": "{place} तक का traffic map पर दिखा रहा हूँ।"},
    "routeInfo": {"hi": "{place} की दूरी और समय मैप पर दिखा रहा हूँ।",
                  "en": "Showing the distance and time to {place} on the map.",
                  "hinglish": "{place} की distance और time map पर दिखा रहा हूँ।"},
    "callingNow": {"hi": "{name} को कॉल कर रहा हूँ।", "en": "Calling {name}.", "hinglish": "{name} को call कर रहा हूँ।"},
    "smsSending": {"hi": "{name} को मैसेज भेज रहा हूँ।", "en": "Sending the message to {name}.",
                   "hinglish": "{name} को message भेज रहा हूँ।"},
    "callOpening": {"hi": "कॉल वाला स्क्रीन खोल रहा हूँ।", "en": "Opening the call screen.", "hinglish": "Call screen खोल रहा हूँ।"},
    "messageOpening": {"hi": "मैसेज लिख दिया। भेजें दबाइए।", "en": "Message typed. Tap Send.",
                       "hinglish": "Message लिख दिया। Send दबाइए।"},
    # ---- problems ----
    "unclear": {"hi": "माफ़ कीजिए, समझ नहीं आया। फिर से बोलिए।", "en": "Sorry, I didn't understand. Could you repeat that?",
                "hinglish": "Sorry, समझ नहीं आया। फिर से बोलिए।"},
    "gaveUp": {"hi": "ठीक है, रुककर फिर कोशिश कीजिए।", "en": "Okay, try again when you are stopped.",
               "hinglish": "ठीक है, रुककर फिर try कीजिए।"},
    "onlyMaps": {"hi": "अभी मैं सिर्फ़ रास्ता और जगह ढूँढ सकता हूँ। बताइए, कहाँ जाना है?",
                 "en": "Right now I can only find places and routes. Where do you want to go?",
                 "hinglish": "अभी मैं सिर्फ़ route और जगह ढूँढ सकता हूँ। बताइए, कहाँ जाना है?"},
    "confirmRide": {"hi": "{place} के लिए {app} खोलूँ?", "en": "Open {app} for {place}?",
                    "hinglish": "{place} के लिए {app} खोलूँ?"},
    "rideOpening": {"hi": "{app} खोल रहा हूँ। Confirm दबाइए।", "en": "Opening {app}. Tap Confirm.",
                    "hinglish": "{app} खोल रहा हूँ। Confirm दबाइए।"},
    "rideOpenApp": {"hi": "{app} खोल रहा हूँ।", "en": "Opening {app}.", "hinglish": "{app} खोल रहा हूँ।"},
    "notYet": {"hi": "यह अभी नहीं होता। रास्ता, कॉल या मैसेज बोलिए।", "en": "I can't do that yet. Ask for a route, a call or a message.",
               "hinglish": "यह अभी नहीं होता। Route, call या message बोलिए।"},
    "noHome": {"hi": "घर का पता सेव नहीं है। कहाँ जाना है?", "en": "Your home address is not saved. Where do you want to go?",
               "hinglish": "Home address save नहीं है। कहाँ जाना है?"},
    "noAddress": {"hi": "ग्राहक का पता नहीं मिला। कहाँ जाना है?",
                  "en": "The customer's address is missing. Where do you want to go?",
                  "hinglish": "Customer का address नहीं मिला। कहाँ जाना है?"},
    "noPhone": {"hi": "कस्टमर का नंबर नहीं मिला।", "en": "The customer's number is missing.", "hinglish": "Customer का number नहीं मिला।"},
    "notFound": {"hi": "{name} नहीं मिले। नाम फिर से बोलिए।", "en": "I couldn't find {name}. Say the name again.",
                 "hinglish": "{name} नहीं मिले। नाम फिर से बोलिए।"},
    # ---- controls ----
    "cancelled": {"hi": "ठीक है, रद्द कर दिया।", "en": "Okay, cancelled.", "hinglish": "ठीक है, cancel कर दिया।"},
    "ending": {"hi": "ड्राइव मोड बंद कर रहा हूँ।", "en": "Ending drive mode.", "hinglish": "Drive mode बंद कर रहा हूँ।"},
    "nothingToRepeat": {"hi": "दोहराने के लिए कुछ नहीं है।", "en": "There is nothing to repeat.",
                        "hinglish": "Repeat करने के लिए कुछ नहीं है।"},
}

# How special destinations / travel words are said back
LABELS = {
    "customer": {"hi": "कस्टमर", "en": "the customer", "hinglish": "customer"},
    "home": {"hi": "घर", "en": "home", "hinglish": "घर"},
    "pickup": {"hi": "पिकअप", "en": "the pickup", "hinglish": "pickup"},
    "tolls": {"hi": "टोल", "en": "tolls", "hinglish": "toll"},
    "highways": {"hi": "हाईवे", "en": "highways", "hinglish": "highway"},
    "two_wheeler": {"hi": "बाइक रास्ता", "en": "bike route", "hinglish": "bike route"},
    "driving": {"hi": "कार रास्ता", "en": "car route", "hinglish": "car route"},
    "walking": {"hi": "पैदल रास्ता", "en": "walking route", "hinglish": "walking route"},
    "transit": {"hi": "बस / मेट्रो", "en": "bus / metro", "hinglish": "bus / metro"},
}
AND = {"hi": " और ", "en": " and ", "hinglish": " और "}

# ---- screen text shared by the website and the app (Hindi first, English second) ----
STATUS = {
    "listening": "सुन रहा हूँ · Listening",
    "confirm": "हाँ या ना बोलिए · Say yes or no",
    "handoff_maps": "मैप खुल गया · DriveSafe keeps listening",
    "handoff_call": "कॉल स्क्रीन खुली · Tap the green button",
    "handoff_message": "मैसेज तैयार · Tap Send in Telegram",
    "handoff_calling": "कॉल लग रहा है · Calling",
    "handoff_sms": "मैसेज जा रहा है · Sending SMS",
    "handoff_ride": "कैब ऐप खुल गया · Tap Confirm there",
    "unclear": "फिर से बोलिए · Try {used} of {max}",
    "gave_up": "रुककर फिर कोशिश करें · Try again when stopped",
}
YES_NO_HINT = "हाँ या ना बोलिए · Say yes or no"
HANDOFF = {  # kind -> (subtitle prefix, button, hint) per language
    "maps": {"hi": ("गूगल मैप्स", "Maps खोलें", "Maps न खुले तो दबाइए"),
             "en": ("Google Maps", "Open Google Maps", "Tap if Maps didn't open"),
             "hinglish": ("Google Maps", "Maps खोलें", "Maps न खुले तो दबाइए")},
    "call": {"hi": ("फ़ोन", "कॉल स्क्रीन खोलें", "हरा बटन दबाकर कॉल कीजिए"),
             "en": ("Phone", "Open call screen", "Tap the green button to call"),
             "hinglish": ("Phone", "Call screen खोलें", "हरा button दबाकर call कीजिए")},
    "calling": {"hi": ("फ़ोन", "कॉल स्क्रीन खोलें", "कॉल अपने आप लग रही है"),
                "en": ("Phone", "Open call screen", "The call is being placed"),
                "hinglish": ("Phone", "Call screen खोलें", "Call अपने आप लग रही है")},
    "sms": {"hi": ("SMS", "SMS खोलें", "मैसेज SMS से अपने आप जा रहा है"),
            "en": ("SMS", "Open SMS", "The message is sent by SMS"),
            "hinglish": ("SMS", "SMS खोलें", "Message SMS से अपने आप जा रहा है")},
    "ride": {"hi": ("कैब", "ऐप खोलें", "वहाँ Confirm दबाइए, DriveSafe बुक नहीं करता"),
             "en": ("Cab", "Open the app", "Tap Confirm there: DriveSafe never books by itself"),
             "hinglish": ("Cab", "App खोलें", "वहाँ Confirm दबाइए, DriveSafe book नहीं करता")},
    "telegram": {"hi": ("टेलीग्राम", "Telegram खोलें", "Telegram में भेजें दबाइए"),
                 "en": ("Telegram", "Open Telegram", "Tap Send in Telegram"),
                 "hinglish": ("Telegram", "Telegram खोलें", "Telegram में Send दबाइए")},
}
TRY_SAYING = {
    "hi": ["घर चलो", "स्टेशन जाना है", "कस्टमर को कॉल करो"],
    "en": ["Take me home", "I want to go to the station", "Call the customer"],
    "hinglish": ["Ghar chalo", "Station jaana hai", "Customer ko call karo"],
}


def render(key: str, lang: str, values: dict[str, str] | None = None) -> str:
    text = REPLIES[key].get(lang) or REPLIES[key]["en"]
    for k, v in (values or {}).items():
        text = text.replace("{" + k + "}", v)
    return text


def label(kind: str, lang: str) -> str:
    return LABELS[kind].get(lang) or LABELS[kind]["en"]
