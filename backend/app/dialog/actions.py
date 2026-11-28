"""Hand-offs to Google Maps. Maps URLs and Android intents need NO API key.

  https://developers.google.com/maps/documentation/urls/get-started
  https://developer.android.com/guide/components/google-maps-intents
"""
from __future__ import annotations

from urllib.parse import quote

from ..nlu.text import normalize
from ..schemas import Action

# mode -> (Maps URL travelmode, google.navigation mode). Transit has no turn-by-turn intent: use the URL.
MODES: dict[str, tuple[str, str | None]] = {
    "two_wheeler": ("two-wheeler", "l"),
    "driving": ("driving", "d"),
    "walking": ("walking", "w"),
    "transit": ("transit", None),
}
MAPS_HOME = "https://www.google.com/maps/@?api=1&map_action=map"


def _q(s: str) -> str:
    return quote(s, safe="")


# If the rider names one of these, the place is in that city: do not add the rider's own city.
KNOWN_CITIES = {normalize(c) for c in [
    "Mumbai", "Navi Mumbai", "Thane", "Pune", "Pimpri", "Chinchwad", "Delhi", "New Delhi", "Noida", "Gurgaon", "Gurugram",
    "Ghaziabad", "Bengaluru", "Bangalore", "Hyderabad", "Secunderabad", "Chennai", "Kolkata", "Ahmedabad", "Surat",
    "Vadodara", "Jaipur", "Jodhpur", "Udaipur", "Lucknow", "Kanpur", "Agra", "Varanasi", "Patna", "Indore", "Bhopal",
    "Nagpur", "Nashik", "Aurangabad", "Kolhapur", "Satara", "Solapur", "Lonavala", "Mahabaleshwar", "Goa", "Chandigarh",
    "Amritsar", "Shimla", "Manali", "Leh", "Ladakh", "Srinagar", "Jammu", "Kochi", "Coimbatore", "Madurai", "Mysuru",
    "Mysore", "Visakhapatnam", "Bhubaneswar", "Guwahati", "Ranchi", "Raipur", "Dehradun",
    "मुंबई", "पुणे", "दिल्ली", "बेंगलुरु", "हैदराबाद", "चेन्नई", "कोलकाता", "नागपुर", "नाशिक", "लोनावला", "जयपुर", "लखनऊ", "पटना",
]}


def with_city(place: str, city: str | None) -> str:
    """'Hinjewadi' + 'Pune' -> 'Hinjewadi, Pune' so Maps picks the right one.

    Not added when the place already names a city: 'Mumbai airport' stays 'Mumbai airport'."""
    n = f" {normalize(place)} "
    if not city or f" {normalize(city)} " in n or any(f" {c} " in n for c in KNOWN_CITIES):
        return place
    return f"{place}, {city}"


def directions(dest: str, label: str, mode: str, origin: str | None = None, stops: list[str] | None = None,
               avoid: list[str] | None = None, navigate: bool = True) -> Action:
    """Route from the current location (or `origin`), through up to 3 `stops`.

    navigate=True: turn-by-turn starts at once. navigate=False: route overview (distance, time, traffic on screen).
    avoid (tolls/highways): Maps URLs cannot avoid, only the Android navigation intent can (avoid=t/h).
    """
    travel, nav_mode = MODES.get(mode, MODES["two_wheeler"])
    stops = (stops or [])[:3]  # phones support up to 3 waypoints
    avoid = [a for a in (avoid or []) if a in ("tolls", "highways")]
    web = f"https://www.google.com/maps/dir/?api=1&destination={_q(dest)}&travelmode={travel}"
    if navigate:
        web += "&dir_action=navigate"
    if origin:
        web += f"&origin={_q(origin)}"
    if stops:
        web += "&waypoints=" + "%7C".join(_q(st) for st in stops)  # "|"-separated, in order
    # google.navigation: current location -> destination only. Other origin / stops / transit / overview: the URL.
    if not navigate or origin or stops or nav_mode is None:
        android = web
    else:
        android = f"google.navigation:q={_q(dest)}&mode={nav_mode}"
        if avoid:
            android += "&avoid=" + "".join({"tolls": "t", "highways": "h"}[a] for a in avoid)
    return Action(type="directions" if navigate else "route_preview", label=label, web_url=web, android_uri=android,
                  mode=mode, origin=origin, stops=stops, avoid=avoid)


def show_place(query: str, label: str) -> Action:
    """Pin on the map, no navigation ("Phoenix Mall kahan hai?")."""
    return Action(type="show_place", label=label, web_url=f"https://www.google.com/maps/search/?api=1&query={_q(query)}",
                  android_uri=f"geo:0,0?q={_q(query)}")


def traffic_map() -> Action:
    """Map around the rider with the live traffic layer."""
    url = f"{MAPS_HOME}&layer=traffic"
    return Action(type="traffic", label="traffic", web_url=url, android_uri=url)


def open_maps() -> Action:
    return Action(type="open_maps", label="Google Maps", web_url=MAPS_HOME, android_uri=MAPS_HOME)


def search_nearby(query: str) -> Action:
    """Maps search around the rider's current location."""
    return Action(type="search", label=query,
                  web_url=f"https://www.google.com/maps/search/?api=1&query={_q(query + ' near me')}",
                  android_uri=f"geo:0,0?q={_q(query)}")


# ---------- v3: book a ride. The cab app opens with the drop filled in; the rider taps Confirm there. ----------
RIDE_APPS = {
    "uber": ("Uber", "com.ubercab"),
    "ola": ("Ola", "com.olacabs.customer"),
    "rapido": ("Rapido", "com.rapido.passenger"),
}


def ride(app: str, place: str | None, label: str | None) -> Action:
    """Uber: its official deep link (developer.uber.com/docs/deep-linking): pickup = current location, drop filled in,
    the rider lands on "Choose a ride" and taps Confirm. Ola / Rapido have no public drop link: the app just opens."""
    name, pkg = RIDE_APPS.get(app, RIDE_APPS["uber"])
    store = f"https://play.google.com/store/apps/details?id={pkg}"
    if app == "uber" or app not in RIDE_APPS:
        uri = "uber://?action=setPickup&pickup=my_location"
        if place:
            uri += f"&dropoff%5Bnickname%5D={_q(label or place)}&dropoff%5Bformatted_address%5D={_q(place)}"
        return Action(type="ride", label=label or name, web_url="https://m.uber.com/", android_uri=uri,
                      fallback_url=store, app_package=pkg)
    return Action(type="ride", label=label or name, web_url=store, android_uri="", fallback_url=store, app_package=pkg)


# ---------- v2: calls and messages. The rider always makes the final tap (Call / Send). ----------
def call(phone: str, name: str, auto: bool = False) -> Action:
    """tel:. Website: the phone's dialer opens with the number (browsers can't place calls).
    auto=True (Android, after the rider's हाँ): the app places the call itself with ACTION_CALL."""
    return Action(type="call", label=name, web_url=f"tel:{phone}", android_uri=f"tel:{phone}", phone=phone, auto=auto)


def message(phone: str, name: str, text: str, auto_sms: bool = False) -> Action:
    """Website: Telegram opens that person's chat with the text typed (t.me/+<phone>?text=...); rider taps Send.
    auto_sms=True (Android, after the rider's हाँ): the app sends it as an SMS itself (Telegram can't be sent by apps)."""
    digits = "+" + "".join(ch for ch in phone if ch.isdigit())
    tg = f"https://t.me/{digits}?text={_q(text)}"
    sms = f"sms:{digits}?body={_q(text)}"
    if auto_sms:
        return Action(type="message", label=name, web_url=tg, android_uri=sms, fallback_url=tg, phone=digits,
                      message=text, auto=True, channel="sms")
    return Action(type="message", label=name, web_url=tg, android_uri=tg, fallback_url=sms, phone=digits, message=text,
                  channel="telegram")
