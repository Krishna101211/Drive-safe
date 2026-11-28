"""Request / response shapes. These are the contract for the website AND the Android app.

Open http://localhost:3000/api/docs to try every endpoint in the browser.
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

Lang = Literal["hi", "en", "hinglish"]
# What DriveSafe just asked: request = "what do you need?", destination = "where to?", query = "what to find?",
# confirm = a yes/no card, who = "whom?", message = "what should I write?", pick = "which Ramesh?"
Asked = Literal["request", "destination", "query", "confirm", "who", "message", "pick"]
Mode = Literal["two_wheeler", "driving", "walking", "transit"]
Screen = Literal["listening", "confirm", "handoff", "unclear", "gave_up"]
Icon = Literal["maps", "call", "telegram", "delivery", "search", "traffic", "ride"]


class SavedPlace(BaseModel):
    name: str = Field(max_length=40, description='What the rider says, e.g. "dukaan"')
    address: str = Field(max_length=200, description="What Google Maps should search for")


class Contact(BaseModel):
    name: str = Field(max_length=60)
    phone: str = Field(max_length=20, description="With country code, e.g. +919999900001")
    aliases: list[str] = Field(default_factory=list, max_length=5, description="Other spellings, e.g. Hindi")


class Profile(BaseModel):
    city: str | None = Field(default=None, max_length=60, description='Added to spoken places: "FC Road" -> "FC Road, Pune"')
    vehicle: Literal["bike", "car"] = "bike"
    home: str | None = Field(default=None, max_length=200, description='Address used for "ghar chalo"')
    places: list[SavedPlace] = Field(default_factory=list, max_length=20)
    contacts: list[Contact] = Field(default_factory=list, max_length=200,
                                    description="The rider's contacts (Android app). Empty = demo contacts")


class Pending(BaseModel):
    """What DriveSafe just asked, plus what the rider already told us (kept while we ask for the missing part)."""
    ask: Asked
    intent: Literal["directions", "change_destination", "search_nearby", "show_place", "route_info", "traffic",
                    "call", "message", "ride"] | None = None
    destination: str | None = None
    origin: str | None = None
    mode: Mode | None = None
    stops: list[str] = Field(default_factory=list, max_length=3)
    avoid: list[Literal["tolls", "highways"]] = Field(default_factory=list)
    contact: Contact | None = None
    message: str | None = Field(default=None, max_length=200)
    options: list[Contact] = Field(default_factory=list, max_length=5, description="choices for 'which Ramesh?'")
    app: Literal["uber", "ola", "rapido"] | None = Field(default=None, description="v3 ride: which cab app")


class Context(BaseModel):
    """Conversation memory. The server is stateless: send back exactly what you received."""
    pending: Pending | None = None
    last_reply: str | None = Field(default=None, max_length=300)
    misses: int = 0
    lang: Lang | None = Field(default=None, description="Language of the last reply (kept for short answers like 'ok')")


class TurnRequest(BaseModel):
    event: Literal["utterance", "start"] = Field(default="utterance", description='"start" = the app opens the conversation')
    text: str = Field(default="", max_length=500)
    lang: Lang = "hi"
    context: Context | None = None
    profile: Profile = Field(default_factory=Profile)
    platform: Literal["web", "android"] = Field(default="web", description='"android": places calls / sends SMS after हाँ, avoids tolls')
    spoken_lang: Literal["en", "hi"] | None = Field(default=None, description="Language detected by speech-to-text; DriveSafe replies in it")


class Action(BaseModel):
    type: Literal["directions", "route_preview", "open_maps", "search", "show_place", "traffic", "call", "message", "ride"]
    label: str
    web_url: str = Field(description="Open this on the website (Maps URL, tel:, t.me link)")
    android_uri: str = Field(description="Android Intent.ACTION_VIEW: google.navigation: / geo: / tel: / t.me / Maps URL")
    fallback_url: str | None = Field(default=None, description="If the first app is missing, e.g. sms: when Telegram is not installed")
    app_package: str | None = Field(default=None, description="v3 ride: Android package of the cab app (open it; Play Store if missing)")
    mode: Mode | None = None
    origin: str | None = Field(default=None, description="null = from the current location")
    stops: list[str] = Field(default_factory=list, description="places to pass on the way (max 3)")
    avoid: list[str] = Field(default_factory=list, description="tolls / highways (applied by the Android Maps intent)")
    phone: str | None = None
    message: str | None = None
    auto: bool = Field(default=False, description="Android: the rider already said हाँ, so the app places the call "
                                                  "(ACTION_CALL) / sends the SMS itself. Website: never (browsers can't)")
    channel: Literal["sms", "telegram"] | None = Field(default=None, description="for messages: sms (sent by the app) or telegram (typed)")


class Card(BaseModel):
    """The yes/no card (bottom sheet in the app, card on the website)."""
    icon: Icon
    title: str = Field(description="The place or person, e.g. 'Shivajinagar'")
    subtitle: str = Field(description="e.g. 'Pune · bike route' or the message text")
    question: str = Field(description="e.g. 'शिवाजीनगर चलें?'")
    hint: str = Field(description="'हाँ या ना बोलिए · Say yes or no'")
    yes: str = "हाँ"
    no: str = "ना"


class Handoff(BaseModel):
    """The green 'done' state after an app was opened."""
    icon: Icon
    title: str = Field(description="What DriveSafe said, e.g. 'रास्ता शुरू कर रहा हूँ'")
    subtitle: str = Field(description="e.g. 'Opening Google Maps · Shivajinagar'")
    button: str = Field(description="Fallback button text, e.g. 'Open Google Maps'")
    hint: str = Field(description="e.g. 'Tap if Maps didn't open' or 'Tap the green button to call'")


class Ui(BaseModel):
    """Everything the website and the app show for this turn, so both always look and say the same."""
    screen: Screen
    highlight: str | None = Field(default=None, description="Word(s) of the transcript to highlight in indigo")
    status: str = Field(description="Line under the ON/OFF switch, Hindi · English")
    card: Card | None = None
    handoff: Handoff | None = None
    try_saying: list[str] = Field(default_factory=list, description="Example phrases ('Try saying' chips)")
    tries: dict[str, int] | None = Field(default=None, description='{"used": 1, "max": 2} after a miss')


class TurnResponse(BaseModel):
    intent: dict
    reply: str = Field(description="Say this out loud (one short sentence)")
    reply_lang: str = Field(description="Language code for text-to-speech, e.g. hi-IN")
    action: Action | None = None
    context: Context
    session: Literal["continue", "end"] = Field(description='"end" = this request is finished; keep listening while ON')
    expect: Asked | None = Field(default=None, description="what DriveSafe asked; null = nothing open")
    understood_by: Literal["rules", "llm", "none"] = "rules"
    ui: Ui


class TranscribeResponse(BaseModel):
    text: str
    provider: str
    confidence: float = Field(description="0..1, 0 = provider gives none")
    language: str | None = None


class VoiceTurnResponse(TurnResponse):
    transcript: str
    provider: str
    confidence: float


class SpeakRequest(BaseModel):
    text: str = Field(min_length=1, max_length=300)
    lang: Lang = "hi"


# ---------- voice-led setup (app first run) ----------
class SetupAnswer(BaseModel):
    step: Literal["language", "vehicle", "city"]
    text: str = Field(default="", max_length=120, description="What the rider said or the chip they tapped")
    lang: Lang = "hi"


class SetupResult(BaseModel):
    step: str
    ok: bool
    value: str | None = Field(default=None, description="hi / en, bike / car, or the city name in English")
    label: str | None = Field(default=None, description="What to show in the rider's bubble, e.g. 'बाइक ✓'")
    reply: str = Field(description="What DriveSafe says next (the next question, or 'say it again')")
    next_step: str | None = None
