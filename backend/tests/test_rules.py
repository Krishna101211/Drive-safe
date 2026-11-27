"""Free backup understanding (used when the AI model is unavailable) + instant controls."""
import pytest

from app.nlu import rules
from app.nlu.text import normalize


def u(text, asked="request"):
    r = rules.understand(text, asked)
    return {k: v for k, v in r.items() if v not in (None, [])}


def test_normalize_removes_nukta_danda_punctuation():
    assert normalize("फ़ोन करो।") == "फोन करो"
    assert normalize("  Hello,  World!! ") == "hello world"


@pytest.mark.parametrize("text,ctl", [
    ("end drive mode", "end"), ("ड्राइव मोड बंद करो", "end"), ("drive mode band karo", "end"),
    ("repeat", "repeat"), ("फिर से बोलो", "repeat"), ("kya bola", "repeat"),
    ("cancel", "cancel"), ("रद्द करो", "cancel"), ("rehne do", "cancel"),
    ("Hinjewadi chalo", None), ("maps kholo", None),
])
def test_instant_controls(text, ctl):
    assert rules.control(text) == ctl


@pytest.mark.parametrize("text", ["maps kholo", "open google maps", "मैप्स खोलो", "Google Map open karo"])
def test_open_maps(text):
    assert u(text) == {"intent": "open_maps"}


@pytest.mark.parametrize("text,expected", [
    ("मुझे बाइक से हिंजवडी जाना है", {"destination": "हिंजवडी", "mode": "two_wheeler"}),
    ("I want to go to Hinjewadi by bike from current location", {"destination": "Hinjewadi", "mode": "two_wheeler"}),
    ("mujhe bike se Hinjewadi jaana hai", {"destination": "Hinjewadi", "mode": "two_wheeler"}),
    ("yahan se Koregaon Park car se le chalo", {"destination": "Koregaon Park", "mode": "driving"}),
    ("Swargate bus stand chalo", {"destination": "Swargate bus stand"}),  # 'bus' is part of the place
    ("take me to FC Road", {"destination": "FC Road"}),
    ("शिवाजीनगर का रास्ता बताओ", {"destination": "शिवाजीनगर"}),
    ("bhai jaldi se Hinjewadi le chalo", {"destination": "Hinjewadi"}),
    ("customer ke paas le chalo", {"destination": "customer"}),
    ("ghar chalo", {"destination": "ghar"}),
])
def test_directions_from_current_location(text, expected):
    assert u(text) == {"intent": "directions", **expected}


@pytest.mark.parametrize("text,origin,dest,mode", [
    ("from Shivajinagar to Swargate", "Shivajinagar", "Swargate", None),
    ("Shivajinagar se Swargate car se", "Shivajinagar", "Swargate", "driving"),
    ("mujhe bike se Baner se Hinjewadi jaana hai", "Baner", "Hinjewadi", "two_wheeler"),
])
def test_directions_with_origin(text, origin, dest, mode):
    r = rules.understand(text)
    assert (r["intent"], r["origin"], r["destination"], r["mode"]) == ("directions", origin, dest, mode)


def test_destination_question_needs_no_command_word():
    assert u("Hinjewadi", asked="destination") == {"intent": "directions", "destination": "Hinjewadi"}
    assert u("mujhe car se jaana hai") == {"intent": "directions", "mode": "driving"}  # place still missing


@pytest.mark.parametrize("text,query", [
    ("paas mein petrol pump dikhao", "petrol pump"), ("nearest hospital", "hospital"),
    ("पास में एटीएम", "एटीएम"), ("ATM near me", "ATM"),
])
def test_nearby_search(text, query):
    assert u(text) == {"intent": "search_nearby", "query": query}


def test_search_without_query_then_answer():
    assert u("search karo") == {"intent": "search_nearby"}
    assert u("puncture wala", asked="query") == {"intent": "search_nearby", "query": "puncture"}


@pytest.mark.parametrize("text,intent", [
    ("customer ko call karo", "call"), ("swiggy kholo", "open_app"), ("hello", "greeting"), ("नमस्ते जी", "greeting"),
    ("हाँ", "yes"), ("nahi", "no"), ("what is the weather", "unknown"), ("धन्यवाद", "unknown"), ("", "unknown"),
])
def test_other_intents(text, intent):
    assert rules.understand(text)["intent"] == intent


@pytest.mark.parametrize("text,expected", [
    ("हाँ", "yes"), ("हां जी", "yes"), ("haan chalo", "yes"), ("Yes", "yes"), ("हाँ चलो ना", "yes"),
    ("नहीं", "no"), ("ना", "no"), ("नहीं, सही नहीं", "no"), ("Koregaon Park", None), ("chahiye", None),
])
def test_yes_no(text, expected):
    assert rules.parse_yes_no(text) == expected


def test_current_location_is_not_an_origin():
    assert rules.is_current_location("current location") and rules.is_current_location(None)
    assert rules.is_current_location("यहाँ से") and not rules.is_current_location("Baner")


def test_wake_phrase():
    assert rules.strip_wake("Hey Drive Safe maps kholo") == (True, "maps kholo")
    assert rules.strip_wake("हे ड्राइव सेफ") == (True, "")
    assert rules.strip_wake("navigate home")[0] is False


# ---------- several instructions in one sentence ----------
@pytest.mark.parametrize("text,expected", [
    ("open google maps and show me route towards Hinjewadi", {"destination": "Hinjewadi"}),
    ("Google Maps kholo aur Hinjewadi ka rasta dikhao", {"destination": "Hinjewadi"}),
    ("मैप्स खोलो और हिंजवडी का रास्ता दिखाओ", {"destination": "हिंजवडी"}),
    ("pehle Baner phir Hinjewadi chalo", {"destination": "Hinjewadi", "stops": ["Baner"]}),
    ("Hinjewadi chalo aur raste mein petrol pump dikhao", {"destination": "Hinjewadi", "stops": ["petrol pump"]}),
    ("petrol pump dhundo phir bike se Hinjewadi jaana hai", {"destination": "Hinjewadi", "stops": ["petrol pump"], "mode": "two_wheeler"}),
    ("Hinjewadi via Baner", {"destination": "Hinjewadi", "stops": ["Baner"]}),
    ("Baner hote hue Hinjewadi chalo", {"destination": "Hinjewadi", "stops": ["Baner"]}),
    ("Shivajinagar se Hinjewadi aur phir Baner car se", {"destination": "Baner", "stops": ["Hinjewadi"], "origin": "Shivajinagar", "mode": "driving"}),
])
def test_several_instructions_become_one_route(text, expected):
    assert u(text) == {"intent": "directions", **expected}


def test_open_maps_plus_search_is_a_search():
    assert u("maps kholo aur paas mein ATM dikhao") == {"intent": "search_nearby", "query": "ATM"}


@pytest.mark.parametrize("text,dest", [("muze swargate jana", "swargate"), ("मुझे स्वारगेट जाना", "स्वारगेट"),
                                       ("mujhe Swargate jana hai", "Swargate")])
def test_how_riders_really_say_it(text, dest):
    assert u(text) == {"intent": "directions", "destination": dest}


# ---------- change route, pickup/drop, show place, traffic, how far, avoid ----------
@pytest.mark.parametrize("text,expected", [
    ("nahi, Wakad chalo", {"intent": "change_destination", "destination": "Wakad"}),
    ("Hinjewadi nahi Wakad chalo", {"intent": "change_destination", "destination": "Wakad"}),
    ("destination badlo", {"intent": "change_destination"}),
    ("pickup pe le chalo", {"intent": "directions", "destination": "pickup"}),
    ("pehle pickup phir customer", {"intent": "directions", "destination": "customer", "stops": ["pickup"]}),
    ("drop location pe le chalo", {"intent": "directions", "destination": "customer"}),
    ("Phoenix Mall dikhao", {"intent": "show_place", "destination": "Phoenix Mall"}),
    ("Swargate kahan hai", {"intent": "show_place", "destination": "Swargate"}),
    ("where is Phoenix Mall", {"intent": "show_place", "destination": "Phoenix Mall"}),
    ("aage traffic kaisa hai", {"intent": "traffic"}),
    ("Hinjewadi road pe traffic hai kya", {"intent": "traffic", "destination": "Hinjewadi road"}),
    ("Hinjewadi kitna door hai", {"intent": "route_info", "destination": "Hinjewadi"}),
    ("kitna time lagega", {"intent": "route_info"}),
    ("Mumbai Airport chalo toll mat lena", {"intent": "directions", "destination": "Mumbai Airport", "avoid": ["tolls"]}),
    ("Lonavala jana hai highway avoid karo", {"intent": "directions", "destination": "Lonavala", "avoid": ["highways"]}),
])
def test_new_requests(text, expected):
    assert u(text) == expected
