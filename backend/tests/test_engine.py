"""Conversation flows (no network), following design/DESIGN_RULES.md. The AI model is simulated; rules are real."""
import asyncio

from app.dialog.engine import run_turn
from app.features import DEMO_JOB, features_for
from app.schemas import Profile, TurnRequest

V2 = features_for("v2")


def turn(text="", lang="hi", context=None, event="utterance", understand=None, platform="web", features=V2, spoken_lang=None,
         **profile):
    req = TurnRequest(event=event, text=text, lang=lang, context=context, platform=platform, spoken_lang=spoken_lang,
                      profile=Profile(**{"city": "Pune", **profile}))
    return asyncio.run(run_turn(req, features=features, job=DEMO_JOB, understand=understand))


def talk(*texts, lang="hi", understand=None, **kw):
    """Start a session, then say each text. Returns every response."""
    r = turn(event="start", lang=lang, **kw)
    out = [r]
    for t in texts:
        r = turn(t, lang=lang, context=r.context, understand=understand, **kw)
        out.append(r)
    return out


def model(**answers):
    """A fake AI model: answers[text] = understanding; anything else -> None (model unavailable)."""
    calls = []

    async def understand(text, asked):
        calls.append((text, asked))
        a = answers.get(text)
        base = {"intent": "unknown", "destination": None, "origin": None, "mode": None, "query": None, "stops": [],
                "avoid": [], "contact": None, "message": None}
        return None if a is None else {**base, **a}
    understand.calls = calls
    return understand


# ---------- opening ----------
def test_opens_with_an_open_question():
    r = turn(event="start")
    assert r.reply == "बताइए, क्या करना है?" and r.expect == "request"
    assert r.ui.screen == "listening" and r.ui.status == "सुन रहा हूँ · Listening"
    assert turn(event="start", lang="en").reply == "Tell me, what do you need?"


# ---------- design rule 6: a spoken place waits for हाँ ----------
def test_spoken_place_shows_a_yes_no_card_then_opens_maps_on_yes():
    _, card, done = talk("मुझे बाइक से शिवाजीनगर जाना है", "हाँ")
    assert card.reply == "शिवाजीनगर चलें?" and card.expect == "confirm" and card.action is None
    assert card.ui.screen == "confirm" and card.ui.card.title == "शिवाजीनगर"
    assert card.ui.card.subtitle == "Pune · बाइक रास्ता" and card.ui.card.hint == "हाँ या ना बोलिए · Say yes or no"
    assert card.ui.highlight == "शिवाजीनगर"
    assert done.ui.screen == "handoff" and done.session == "end"
    assert done.reply == "शिवाजीनगर का रास्ता शुरू कर रहा हूँ।"
    assert done.ui.handoff.button == "Maps खोलें" and done.ui.handoff.title == done.reply
    assert "travelmode=two-wheeler" in done.action.web_url and "dir_action=navigate" in done.action.web_url
    assert done.action.android_uri.startswith("google.navigation:q=") and done.action.android_uri.endswith("&mode=l")


def test_english_card_and_car():
    _, card, done = talk("I want to go to Hinjewadi by car", "yes", lang="en")
    assert card.reply == "Go to Hinjewadi?" and card.ui.card.subtitle == "Pune · car route"
    assert done.reply == "Starting the route to Hinjewadi." and "travelmode=driving" in done.action.web_url


def test_no_with_a_new_place_asks_about_the_new_place():
    _, _, card2 = talk("Shivajinagar chalo", "nahi, Koregaon Park")
    assert card2.expect == "confirm" and card2.reply == "अब Koregaon Park चलें?"


def test_plain_no_asks_where_and_repeating_the_place_means_yes():
    _, _, again = talk("Shivajinagar chalo", "नहीं")
    assert again.reply == "कहाँ जाना है?" and again.expect == "destination"
    *_, done = talk("Hinjewadi chalo", "Hinjewadi")
    assert done.action is not None


def test_known_places_skip_the_card():
    _, r = talk("customer ke paas le chalo")
    assert r.action and r.reply == "कस्टमर का रास्ता शुरू कर रहा हूँ।" and "Shivajinagar" in r.action.web_url
    _, r = talk("pickup pe le chalo", lang="hinglish")
    assert r.action and "Vaishali" in r.action.web_url
    _, r = talk("ghar chalo", home="Baner Road, Pune")
    assert r.action and "Baner" in r.action.web_url
    _, r = talk("घर चलो")
    assert r.reply.startswith("घर का पता सेव नहीं है") and r.expect == "destination"


def test_open_maps_then_a_place_then_yes():
    _, maps, card, done = talk("maps kholo", "Hinjewadi", "haan")
    assert maps.action.type == "open_maps" and maps.ui.screen == "handoff" and maps.expect == "destination"
    assert card.expect == "confirm" and done.action.type == "directions"


def test_asks_only_for_what_is_missing_and_remembers_the_rest():
    _, ask, card, done = talk("I want to go by car", "Hinjewadi", "yes", lang="en")
    assert ask.reply == "Where do you want to go?" and ask.context.pending.mode == "driving"
    assert card.ui.card.subtitle.endswith("car route") and "travelmode=driving" in done.action.web_url


def test_route_from_another_place_and_stops():
    _, card, done = talk("Shivajinagar se Swargate car se", "haan", lang="hinglish")
    assert card.reply == "Shivajinagar से Swargate चलें?"
    assert "origin=Shivajinagar%2C%20Pune" in done.action.web_url and done.action.android_uri == done.action.web_url
    _, card, done = talk("pehle Baner phir Hinjewadi chalo", "haan", lang="hinglish")
    assert card.reply == "Baner होते हुए Hinjewadi चलें?"
    assert "waypoints=Baner%2C%20Pune" in done.action.web_url


def test_pickup_then_customer_needs_no_card():
    _, r = talk("First the pickup, then the customer", lang="en")
    assert r.action and r.reply == "Starting the route to the customer via the pickup."
    assert "waypoints=Vaishali" in r.action.web_url


def test_change_destination_mid_ride():
    _, card, done = talk("No, take me to Wakad instead", "yes", lang="en")
    assert card.reply == "Go to Wakad instead?" and done.reply == "Okay, now starting the route to Wakad."
    _, ask, card, _ = talk("destination badlo", "Wakad", "haan")
    assert ask.reply == "ठीक है, नई जगह बताइए।" and card.reply == "अब Wakad चलें?"


# ---------- no card needed: these only show things ----------
def test_nearby_search_show_place_traffic_and_how_far_act_at_once():
    _, r = talk("paas mein petrol pump dikhao")
    assert r.action.type == "search" and r.reply == "आस-पास petrol pump दिखा रहा हूँ।" and r.ui.highlight == "petrol pump"
    _, r = talk("Phoenix Mall kahan hai")
    assert r.action.type == "show_place" and r.action.android_uri.startswith("geo:0,0?q=Phoenix")
    _, r = talk("aage traffic kaisa hai", lang="en")
    assert r.action.type == "traffic" and "layer=traffic" in r.action.web_url
    _, r = talk("Hinjewadi kitna door hai", lang="hinglish")
    assert r.action.type == "route_preview" and "dir_action" not in r.action.web_url


def test_avoid_tolls_is_honest_on_the_website_and_real_on_android():
    _, _, web = talk("Take me to Mumbai Airport, avoid tolls", "yes", lang="en")
    assert web.reply.startswith("Opening the route to Mumbai Airport. To avoid tolls")
    _, _, app = talk("Take me to Mumbai Airport, avoid tolls", "yes", lang="en", platform="android")
    assert app.reply == "Starting the route to Mumbai Airport, avoiding tolls." and app.action.android_uri.endswith("&avoid=t")


# ---------- v2: calls (the rider taps Call) ----------
def test_call_the_customer_card_then_dialer():
    _, card, done = talk("customer ko call karo", "हाँ")
    assert card.reply == "Ramesh को कॉल करूँ?" and card.ui.card.icon == "call"
    assert card.ui.card.subtitle == "+91 99999 00000"
    assert done.action.type == "call" and done.action.web_url == "tel:+919999900000"
    assert done.reply == "कॉल वाला स्क्रीन खोल रहा हूँ।" and done.ui.status == "कॉल स्क्रीन खुली · Tap the green button"
    assert done.ui.handoff.hint == "हरा बटन दबाकर कॉल कीजिए"


def test_which_ramesh_then_card_then_dialer():
    _, which, card, done = talk("रमेश को कॉल करो", "पाटिल", "हाँ")
    assert which.reply == "कौन से: Kumar और Patil?" and which.expect == "pick"
    assert card.reply == "Ramesh Patil को कॉल करूँ?" and done.action.web_url == "tel:+919999900002"


def test_call_without_a_name_asks_whom():
    _, ask, card = talk("call karo", "Priya", lang="hinglish")
    assert ask.reply == "किसे call करूँ?" and ask.expect == "who"
    assert card.reply == "Priya Sharma को call करूँ?"


def test_no_on_a_call_card_cancels():
    _, _, r = talk("customer ko call karo", "नहीं")
    assert r.reply == "ठीक है, रद्द कर दिया।" and r.action is None and r.session == "end"


# ---------- v2: Telegram messages (the rider taps Send) ----------
def test_message_card_then_telegram_with_text_typed():
    _, card, done = talk("customer ko bolo 5 minute mein aa raha hoon", "haan", lang="hinglish")
    assert card.reply == "Ramesh को भेजूँ: “5 minute mein aa raha hoon”?" and card.ui.card.icon == "telegram"
    assert done.action.type == "message"
    assert done.action.web_url == "https://t.me/+919999900000?text=5%20minute%20mein%20aa%20raha%20hoon"
    assert done.action.fallback_url.startswith("sms:+919999900000?body=5%20minute")
    assert done.ui.status == "मैसेज तैयार · Tap Send in Telegram"


def test_message_asks_what_to_write():
    m = model(**{"Send a message to Priya": {"intent": "message", "contact": "Priya"},
                 "main gate pe hoon": {"intent": "message", "message": "main gate pe hoon"}})
    _, ask, card, done = talk("Send a message to Priya", "main gate pe hoon", "yes", lang="en", understand=m)
    assert ask.reply == "What should I write?" and ask.expect == "message"
    assert card.reply == "Send to Priya Sharma: “main gate pe hoon”?"
    assert done.action.web_url.startswith("https://t.me/+919999900003?text=main%20gate")


def test_calls_are_off_in_v1():
    _, r = talk("customer ko call karo", features=features_for("v1"))
    assert r.action is None and r.reply.startswith("अभी मैं सिर्फ़ रास्ता")


# ---------- the AI model understands; rules are the backup ----------
def test_model_understands_messy_speech():
    m = model(**{"arre bhai woh naya mall jo highway pe hai wahan bike se le chalo":
                 {"intent": "directions", "destination": "Phoenix Mall", "mode": "two_wheeler"}})
    _, card = talk("arre bhai woh naya mall jo highway pe hai wahan bike se le chalo", understand=m)
    assert card.understood_by == "llm" and card.ui.card.title == "Phoenix Mall" and m.calls[0][1] == "request"


def test_yes_no_never_calls_the_model():
    m = model(**{"Hinjewadi chalo": {"intent": "directions", "destination": "Hinjewadi"}})
    talk("Hinjewadi chalo", "हाँ", understand=m)
    assert [c[0] for c in m.calls] == ["Hinjewadi chalo"]


def test_rules_take_over_when_the_model_is_unavailable():
    m = model()
    _, card = talk("मुझे बाइक से हिंजवडी जाना है", understand=m)
    assert card.understood_by == "rules" and card.expect == "confirm" and len(m.calls) == 1


def test_controls_never_wait_for_the_model():
    m = model()
    _, r = talk("रद्द करो", understand=m)
    assert r.session == "end" and r.reply == "ठीक है, रद्द कर दिया।" and m.calls == []


# ---------- didn't understand (design E2) ----------
def test_unclear_shows_try_saying_and_try_count_then_gives_up():
    _, a, b = talk("मौसम कैसा है", "आज कौन सा दिन है")
    assert a.ui.screen == "unclear" and a.ui.status == "फिर से बोलिए · Try 1 of 2"
    assert a.ui.try_saying == ["घर चलो", "स्टेशन जाना है", "कस्टमर को कॉल करो"] and a.ui.tries == {"used": 1, "max": 2}
    assert b.ui.screen == "gave_up" and b.session == "end" and b.reply.startswith("ठीक है, रुककर")


def test_greeting_and_repeat_keep_the_question_open():
    _, g = talk("नमस्ते")
    assert g.reply == "बताइए, क्या करना है?"
    _, card, rep = talk("Hinjewadi chalo", "फिर से बोलो")
    assert rep.reply == card.reply and rep.expect == "confirm"


def test_end_drive_mode():
    _, r = talk("ड्राइव मोड बंद करो")
    assert r.session == "end" and r.reply == "ड्राइव मोड बंद कर रहा हूँ।"


def test_city_hint_is_not_added_when_the_rider_names_another_city():
    from app.dialog.actions import with_city
    assert with_city("Mumbai airport", "Pune") == "Mumbai airport"
    assert with_city("airport", "Pune") == "airport, Pune"



# ---------- pure English is understood and answered in English ----------
def test_pure_english_with_the_hindi_button_gets_english_replies():
    _, card, done = talk("Take me to Shivajinagar by bike", "yes")  # UI language = हिन्दी
    assert card.reply == "Go to Shivajinagar?" and card.ui.card.subtitle == "Pune · bike route"
    assert done.reply == "Starting the route to Shivajinagar."
    _, card = talk("Call the customer")
    assert card.reply == "Call Ramesh?"
    _, r = talk("Show me petrol pumps near me")
    assert r.action.type == "search" and r.reply.startswith("Showing petrol pump")


def test_speech_engine_language_wins_and_short_answers_keep_it():
    r = turn("Shivajinagar chalo", spoken_lang="en", context=turn(event="start").context)  # the engine said: English
    assert r.reply == "Go to Shivajinagar?"
    ok = turn("ok", context=r.context)  # 'ok' alone keeps English
    assert ok.reply == "Starting the route to Shivajinagar."
    hi = turn("मुझे स्वारगेट जाना है", lang="en")  # Hindi speech with the English button -> Hindi reply
    assert hi.reply == "स्वारगेट चलें?"


# ---------- Android: after हाँ the app places the call / sends the SMS itself ----------
def test_android_places_the_call_itself_after_yes():
    _, card, done = talk("Call the customer", "yes", platform="android")
    assert card.reply == "Call Ramesh?"
    assert done.reply == "Calling Ramesh." and done.action.auto is True and done.action.android_uri == "tel:+919999900000"
    assert done.ui.status == "कॉल लग रहा है · Calling" and done.ui.handoff.hint == "The call is being placed"
    _, _, web = talk("Call the customer", "yes")  # website: dialer only, the rider taps Call
    assert web.action.auto is False and web.reply == "Opening the call screen."


def test_android_sends_the_sms_itself_after_yes_by_voice():
    _, card, done = talk("customer ko bolo 5 minute mein aa raha hoon", "हाँ", lang="hinglish", platform="android")
    assert card.reply.startswith("Ramesh को भेजूँ")
    assert done.action.auto is True and done.action.channel == "sms"
    assert done.action.android_uri == "sms:+919999900000?body=5%20minute%20mein%20aa%20raha%20hoon"
    assert done.action.fallback_url.startswith("https://t.me/+919999900000?text=")  # Telegram still one tap away
    assert done.reply == "Ramesh को message भेज रहा हूँ।" and done.ui.status == "मैसेज जा रहा है · Sending SMS"


def test_no_with_a_new_name_calls_that_person_instead():
    m = model(**{"Ramesh Kumar ko call karo": {"intent": "call", "contact": "Ramesh Kumar"},
                 "Priya ko call karo": {"intent": "call", "contact": "Priya"}})
    _, card, fixed = talk("Ramesh Kumar ko call karo", "nahi, Priya ko call karo", lang="hinglish", understand=m)
    assert card.expect == "confirm"
    assert fixed.expect == "confirm" and "Priya" in fixed.reply and fixed.action is None   # asks again: never calls on "no"
