"""One conversation turn: what the rider said -> what DriveSafe does, says and shows. Stateless: context travels along.

The flow follows design/DESIGN_RULES.md and is decided by what the rider says, one step at a time:
  start                                 -> "बताइए, क्या करना है?"
  "mujhe bike se Shivajinagar jaana hai" -> yes/no card "Shivajinagar चलें?" -> "हाँ" -> Maps, turn-by-turn starts
  "customer ke paas le chalo" / "ghar"   -> known places act at once (no card)
  "maps kholo"                          -> Google Maps opens, keeps listening for a place
  "paas mein petrol pump" / "X kahan hai" / "traffic" / "kitna door" -> Maps search / pin / traffic / overview
  "customer ko call karo"               -> card "Ramesh को कॉल करूँ?" -> "हाँ" -> dialer with the number (rider taps Call)
  "customer ko bolo 5 minute mein aa raha hoon" -> card -> "हाँ" -> Telegram with the text typed (rider taps Send)

Understanding: instant controls by rules -> the AI model (understand) -> free rules if the model is unavailable.
Every response carries `ui`: what the website and the app show, so both always match.
"""
from __future__ import annotations

from collections.abc import Awaitable, Callable

from ..features import DEMO_CONTACTS
from ..languages import codes
from ..nlu import rules
from ..nlu.names import clean_message, match_names
from ..nlu.text import normalize
from ..schemas import Action, Card, Contact, Context, Handoff, Pending, TurnRequest, TurnResponse, Ui
from . import actions
from .replies import AND, HANDOFF, STATUS, TRY_SAYING, YES_NO_HINT, label, render

MAX_MISSES = 2  # "didn't understand" twice in a row -> stop asking (design: "Try 1 of 2")
_VEHICLE_MODE = {"bike": "two_wheeler", "car": "driving"}
_ROUTE_INTENTS = ("directions", "change_destination")
_PLACE_INTENTS = ("directions", "change_destination", "show_place", "route_info", "traffic")
_MAPS_ACTIONS = ("directions", "route_preview", "open_maps", "search", "show_place", "traffic")

# understand(text, asked) -> understanding dict (see nlu/llm.py) or None when the model is not available
UnderstandFn = Callable[[str, str], Awaitable[dict | None]]


async def run_turn(req: TurnRequest, *, features: dict[str, bool], job: dict,
                   understand: UnderstandFn | None = None) -> TurnResponse:
    return await _Turn(req, features, job, understand).run()


class _Turn:
    def __init__(self, req: TurnRequest, features: dict[str, bool], job: dict, understand: UnderstandFn | None):
        self.req, self.features, self.job, self.understand = req, features, job, understand
        self.lang = req.lang
        self.ctx = req.context or Context()
        self.prof = req.profile
        self.intent: dict = {"intent": "unknown"}
        self.by = "rules"
        self.highlight: str | None = None

    # =============== output ===============
    def out(self, text: str, *, pending: Pending | None = None, action: Action | None = None, end: bool = False,
            misses: int = 0, screen: str | None = None, card: Card | None = None) -> TurnResponse:
        if end:
            pending = None
        if screen is None:
            screen = "confirm" if pending and pending.ask == "confirm" else ("handoff" if action else "listening")
        ui = Ui(screen=screen, highlight=self.highlight, status=self._status(screen, action, misses), card=card,
                handoff=self._handoff(text, action) if action else None)
        if screen in ("unclear", "gave_up"):
            ui.try_saying = TRY_SAYING.get(self.lang, TRY_SAYING["en"])
            ui.tries = {"used": min(misses or MAX_MISSES, MAX_MISSES), "max": MAX_MISSES}
        return TurnResponse(
            intent=self.intent, reply=text, reply_lang=codes(self.lang)["tts"], action=action,
            context=Context(pending=pending, last_reply=text, misses=misses, lang=self.lang),  # type: ignore[arg-type]
            session="end" if end else "continue", expect=pending.ask if pending else None,
            understood_by=self.by,  # type: ignore[arg-type]
            ui=ui,
        )

    def say(self, key: str, values: dict[str, str] | None = None, **kw) -> TurnResponse:
        return self.out(render(key, self.lang, values), **kw)

    def ask(self, key: str, pending: Pending, values: dict[str, str] | None = None, misses: int = 0) -> TurnResponse:
        return self.say(key, values, pending=pending, misses=misses)

    def _status(self, screen: str, action: Action | None, misses: int) -> str:
        if screen == "handoff" and action:
            if action.type == "call":
                return STATUS["handoff_calling" if action.auto else "handoff_call"]
            if action.type == "message":
                return STATUS["handoff_sms" if action.auto else "handoff_message"]
            if action.type == "ride":
                return STATUS["handoff_ride"]
            return STATUS["handoff_maps"]
        if screen == "unclear":
            return STATUS["unclear"].format(used=min(misses, MAX_MISSES), max=MAX_MISSES)
        return STATUS.get(screen, STATUS["listening"])

    def _handoff(self, text: str, action: Action) -> Handoff:
        kind = ("calling" if action.auto else "call") if action.type == "call" else \
            ("sms" if action.auto else "telegram") if action.type == "message" else \
            "ride" if action.type == "ride" else "maps"
        prefix, button, hint = HANDOFF[kind].get(self.lang) or HANDOFF[kind]["en"]
        sub = prefix if action.type == "open_maps" else f"{prefix} · {action.label}"
        if action.type == "call" and action.phone:
            sub = f"{prefix} · {action.label} · {pretty_phone(action.phone)}"
        return Handoff(icon={"maps": "maps", "call": "call", "calling": "call", "telegram": "telegram", "sms": "telegram",
                             "ride": "ride"}[kind],
                       title=text, subtitle=sub,
                       button=button, hint=hint)

    # =============== main ===============
    async def run(self) -> TurnResponse:
        if self.req.event == "start":
            self.intent = {"intent": "start"}
            return self.ask("askWhat", Pending(ask="request"))

        text = self.req.text.strip()
        self.lang = self.reply_lang(text)
        ctl = rules.control(text)  # stop / cancel / repeat never wait for the model
        if ctl:
            self.intent = {"intent": ctl}
            return self.control(ctl)

        p = self.ctx.pending
        if p and p.ask == "confirm":
            return await self.on_confirm(p, text)
        if p and p.ask == "pick":
            picked = self.pick(p, text)
            if picked:
                return picked

        ride = rules.ride_request(text) if self.features.get("rides") else None
        if ride:
            self.intent = {"intent": "ride", **ride}
            return self.ride(ride)

        u = await self.understand_text(text, p.ask if p else "request")
        if u["intent"] in ("cancel", "repeat", "end"):
            return self.control(u["intent"])
        return self.decide(self.merge(u, text))

    def reply_lang(self, text: str) -> str:
        """Answer in the language the rider spoke: English sentence -> English, Hindi/Hinglish -> Hindi (or Hinglish).
        Short answers ('ok', 'हाँ') keep the conversation's language."""
        if self.ctx.pending and self.ctx.pending.ask == "message":
            return self.ctx.lang or self.req.lang  # a dictated message never changes the reply language
        spoken = self.req.spoken_lang or rules.detect_lang(text)
        if spoken == "en":
            return "en"
        if spoken == "hi":
            return self.req.lang if self.req.lang in ("hi", "hinglish") else "hi"
        return self.ctx.lang or self.req.lang

    async def understand_text(self, text: str, asked: str) -> dict:
        u = await self.understand(text, asked) if self.understand else None
        if u is not None and u["intent"] != "unknown":
            self.by = "llm"
        else:  # model unavailable, or it did not understand: the free rules get a look (no extra API call)
            r = rules.understand(text, asked)
            if u is None or r["intent"] != "unknown":
                u = r
        u = {"stops": [], "avoid": [], "contact": None, "message": None, **u}
        self.intent = u
        return u

    def control(self, ctl: str) -> TurnResponse:
        if ctl == "end":
            return self.say("ending", end=True)
        if ctl == "cancel":
            return self.say("cancelled", end=True)
        if self.ctx.last_reply:  # repeat: same words, same open question
            return self.out(self.ctx.last_reply, pending=self.ctx.pending, misses=self.ctx.misses)
        return self.say("nothingToRepeat", pending=self.ctx.pending)

    def merge(self, u: dict, text: str) -> dict:
        """Combine this answer with what the rider said before ('bike se' earlier + 'Hinjewadi' now)."""
        p = self.ctx.pending
        if not p or not p.intent:
            return u
        u = dict(u)
        if p.intent in _PLACE_INTENTS and u["intent"] in ("directions", "unknown") and u.get("destination"):
            u["intent"] = p.intent
            u["mode"] = u.get("mode") or p.mode
            u["origin"] = u.get("origin") or p.origin
            u["stops"] = (p.stops or []) + [st for st in u.get("stops") or [] if st not in (p.stops or [])]
            u["avoid"] = sorted(set(u.get("avoid") or []) | set(p.avoid or []))
        elif p.intent == "search_nearby" and u["intent"] in ("search_nearby", "directions", "unknown") and (u["query"] or u["destination"]):
            u["intent"], u["query"] = "search_nearby", u["query"] or u["destination"]
        elif p.intent in ("call", "message") and p.ask == "who" and u["intent"] in ("call", "message", "unknown", "directions"):
            u["intent"] = p.intent  # "Ramesh" answers "whom?"
            u["contact"] = u.get("contact") or u.get("destination") or rules.extract_place(text) or None
            u["message"] = u.get("message") or p.message
        elif p.intent == "message" and p.ask == "message" and u["intent"] not in ("call",):
            u["intent"] = "message"  # the whole sentence answers "what should I write?"
            u["message"] = u.get("message") or text
            u["contact"] = p.contact.name if p.contact else u.get("contact")
            self._known_contact = p.contact
        elif p.intent in _ROUTE_INTENTS and u["intent"] == "directions":
            u["mode"] = u.get("mode") or p.mode
        return u

    def decide(self, u: dict) -> TurnResponse:
        u = combine_instructions(u)
        intent = u["intent"]
        if intent in _ROUTE_INTENTS:
            return self.route(u, changed=intent == "change_destination")
        if intent == "open_maps":  # open Maps, then keep listening: the rider can say a place next
            return self.say("mapsOpened", action=actions.open_maps(), pending=Pending(ask="destination", intent="directions"))
        if intent == "search_nearby":
            if not u["query"]:
                return self.ask("askQuery", Pending(ask="query", intent="search_nearby"))
            self.highlight = u["query"]
            return self.say("searching", {"query": u["query"]}, action=actions.search_nearby(u["query"]), end=True)
        if intent == "show_place":
            return self.show_place(u)
        if intent == "traffic":
            return self.traffic(u)
        if intent == "route_info":
            return self.route_info(u)
        if intent == "call":
            return self.call(u) if self.features.get("call") else self.ask("onlyMaps", Pending(ask="destination", intent="directions"))
        if intent == "message":
            return self.message(u) if self.features.get("telegram") else self.ask("onlyMaps", Pending(ask="destination", intent="directions"))
        if intent == "open_app":
            return self.ask("notYet" if self.features.get("call") else "onlyMaps", Pending(ask="request"))
        if intent in ("greeting", "yes"):
            return self.ask(self.question_key(), self.ctx.pending or Pending(ask="request"))
        if intent == "no":
            return self.say("cancelled", end=True)
        return self.miss()

    def question_key(self) -> str:
        p = self.ctx.pending
        if p and p.intent == "show_place":
            return "askPlace"
        if p and p.ask == "who":
            return "askWhoCall" if p.intent == "call" else "askWhoMsg"
        return {"request": "askWhat", "destination": "askDest", "query": "askQuery", "message": "askMessage"}.get(
            p.ask if p else "request", "askWhat")

    def miss(self, pending: Pending | None = None) -> TurnResponse:
        misses = self.ctx.misses + 1
        self.by = "none"
        if misses >= MAX_MISSES:
            return self.say("gaveUp", end=True, screen="gave_up", misses=misses)
        return self.say("unclear", pending=pending or self.ctx.pending, misses=misses, screen="unclear")

    # =============== yes / no ===============
    async def on_confirm(self, p: Pending, text: str) -> TurnResponse:
        yn = rules.parse_yes_no(text)  # free and instant: yes/no never needs the model
        correction = rules.extract_place(rules.strip_yes_no(text)) if p.intent in _ROUTE_INTENTS else ""
        if p.intent in _ROUTE_INTENTS and correction and normalize(correction) == normalize(p.destination or ""):
            yn = "yes"  # repeating the place = yes
        if yn is None:
            u = await self.understand_text(text, "confirm")
            if u["intent"] in ("yes", "no"):
                yn = u["intent"]
            elif u["intent"] not in ("unknown", "greeting"):
                return self.decide(u)  # the rider asked for something else instead
            else:
                misses = self.ctx.misses + 1
                if misses >= MAX_MISSES:
                    return self.say("gaveUp", end=True, screen="gave_up", misses=misses)
                return self.out(self.ctx.last_reply or render("askWhat", self.lang), pending=p, misses=misses,
                                card=self._card_for(p))
        self.intent = {"intent": yn}
        if yn == "yes":
            return self.execute(p)
        if p.intent in ("call", "message") and yn == "no":
            # "नहीं, आदित्य को call करो": a correction in the same breath -> do that instead of just cancelling
            rest = rules.strip_yes_no(text)
            if rest and len(normalize(rest).split()) >= 2:
                u = await self.understand_text(rest, "request")
                if u["intent"] in ("call", "message", "ride", "directions", "search_nearby"):
                    return self.decide(self.merge(u, rest))
        if p.intent in _ROUTE_INTENTS:
            if correction and normalize(correction) != normalize(p.destination or ""):  # "nahi, Koregaon Park"
                return self.route({"destination": correction, "mode": p.mode, "origin": p.origin, "stops": [],
                                   "avoid": p.avoid}, changed=True)
            return self.ask("askDest", Pending(ask="destination", intent="directions", mode=p.mode))
        return self.say("cancelled", end=True)

    def execute(self, p: Pending) -> TurnResponse:
        if p.intent in _ROUTE_INTENTS:
            return self.route({"destination": p.destination, "origin": p.origin, "mode": p.mode, "stops": p.stops,
                               "avoid": p.avoid}, changed=p.intent == "change_destination", confirmed=True)
        if p.intent == "call" and p.contact:
            return self.call_now(p.contact)
        if p.intent == "message" and p.contact and p.message:
            return self.message_now(p.contact, p.message)
        if p.intent == "ride":
            return self.ride_now(p.app or "uber", p.destination, p.origin)
        return self.miss()

    def _card_for(self, p: Pending) -> Card | None:
        if p.intent in _ROUTE_INTENTS and p.destination:
            place, said, _ = self.resolve(p.destination)
            return self._route_card(said, p.mode or "two_wheeler", self.ctx.last_reply or "")
        if p.intent == "call" and p.contact:
            return Card(icon="call", title=p.contact.name, subtitle=pretty_phone(p.contact.phone),
                        question=self.ctx.last_reply or "", hint=YES_NO_HINT)
        if p.intent == "message" and p.contact:
            return Card(icon="telegram", title=p.contact.name, subtitle=f"“{p.message}”", question=self.ctx.last_reply or "",
                        hint=YES_NO_HINT)
        if p.intent == "ride" and p.destination:
            return Card(icon="ride", title=p.origin or p.destination, subtitle=actions.RIDE_APPS[p.app or "uber"][0],
                        question=self.ctx.last_reply or "", hint=YES_NO_HINT)
        return None

    def _route_card(self, said: str, mode: str, question: str) -> Card:
        sub = " · ".join(x for x in (self.prof.city, label(mode, self.lang)) if x)
        return Card(icon="maps", title=said, subtitle=sub, question=question, hint=YES_NO_HINT)

    # =============== routes (also: change the destination mid-ride) ===============
    def _mode(self, u: dict) -> str:
        return u.get("mode") or _VEHICLE_MODE.get(self.prof.vehicle, "two_wheeler")

    def _ask_place(self, key: str, u: dict, intent: str) -> TurnResponse:
        return self.ask(key, Pending(ask="destination", intent=intent, origin=u.get("origin"), mode=u.get("mode"),
                                     stops=list(u.get("stops") or [])[:3], avoid=list(u.get("avoid") or [])))

    def route(self, u: dict, changed: bool = False, confirmed: bool = False) -> TurnResponse:
        mode = self._mode(u)
        origin = u.get("origin")
        dest = u.get("destination")
        stops = list(u.get("stops") or [])[:3]
        avoid = list(u.get("avoid") or [])
        intent = "change_destination" if changed else "directions"
        if not dest:  # ask only for what is missing, remember the rest
            return self._ask_place("askNewDest" if changed else "askDest", {**u, "mode": mode}, intent)
        place, said, kind = self.resolve(dest)
        if place is None:  # e.g. "ghar" without a saved home
            return self._ask_place(said, {**u, "mode": mode}, intent)
        origin_q = None if rules.is_current_location(origin) else actions.with_city(origin, self.prof.city)
        resolved = [self.resolve(st) for st in stops]
        stop_q = [q for q, _, _ in resolved if q]
        stop_said = [lbl for q, lbl, _ in resolved if q]
        spoken = kind == "spoken" or any(k == "spoken" for _, _, k in resolved)
        self.highlight = said

        if spoken and not confirmed:  # design rule 6: never act without a हाँ for a spoken place
            if changed:
                key, values = "confirmChange", {"place": said}
            elif stop_q:
                key, values = "confirmRouteVia", {"stops": ", ".join(stop_said), "place": said}
            elif origin_q:
                key, values = "confirmRouteFrom", {"origin": origin or "", "place": said}
            else:
                key, values = "confirmRoute", {"place": said}
            question = render(key, self.lang, values)
            pending = Pending(ask="confirm", intent=intent, destination=dest, origin=origin, mode=mode, stops=stops,
                              avoid=avoid)
            return self.out(question, pending=pending, card=self._route_card(said, mode, question))

        action = actions.directions(place, said, mode, origin_q, stop_q, avoid)
        if avoid:  # only the Android Maps intent can avoid; the website must say so honestly
            avoid_said = AND[self.lang].join(label(a, self.lang) for a in avoid)
            key = "routeAvoid" if self.req.platform == "android" and action.android_uri.startswith("google.navigation") \
                else "routeAvoidWeb"
            return self.say(key, {"avoid": avoid_said, "place": said}, action=action, end=True)
        if changed:
            return self.say("routeChanged", {"place": said}, action=action, end=True)
        if stop_q:
            return self.say("routeVia", {"stops": ", ".join(stop_said), "place": said}, action=action, end=True)
        if origin_q:
            return self.say("routeFrom", {"origin": origin or "", "place": said}, action=action, end=True)
        return self.say("routeStart", {"place": said}, action=action, end=True)

    # =============== show a place / traffic / how far (no navigation, no card needed) ===============
    def show_place(self, u: dict) -> TurnResponse:
        if not u.get("destination"):
            return self._ask_place("askPlace", u, "show_place")
        place, said, _ = self.resolve(u["destination"])
        if place is None:
            return self._ask_place(said, u, "show_place")
        self.highlight = said
        return self.say("showPlace", {"place": said}, action=actions.show_place(place, said), end=True)

    def traffic(self, u: dict) -> TurnResponse:
        if not u.get("destination"):  # "aage traffic kaisa hai": live traffic around the rider
            return self.say("trafficHere", action=actions.traffic_map(), end=True)
        place, said, _ = self.resolve(u["destination"])
        if place is None:
            return self._ask_place(said, u, "traffic")
        self.highlight = said  # route overview: Google Maps colours the route by live traffic
        return self.say("trafficTo", {"place": said},
                        action=actions.directions(place, said, self._mode(u), navigate=False), end=True)

    def route_info(self, u: dict) -> TurnResponse:
        if not u.get("destination"):
            return self._ask_place("askDest", u, "route_info")
        place, said, _ = self.resolve(u["destination"])
        if place is None:
            return self._ask_place(said, u, "route_info")
        self.highlight = said  # free and easy to show: Maps' route overview displays distance and time
        return self.say("routeInfo", {"place": said},
                        action=actions.directions(place, said, self._mode(u), navigate=False), end=True)

    def resolve(self, dest: str) -> tuple[str | None, str, str]:
        """(what Maps should search, how we say it, kind). kind: spoken | customer | pickup | home | saved.
        When it cannot be resolved: (None, reply_key, kind)."""
        n = normalize(dest)
        if n == "pickup" or (rules.mentions_pickup(dest) and len(n.split()) <= 2):
            if not self.job.get("pickup_address"):
                return None, "noAddress", "pickup"
            return self.job["pickup_address"], label("pickup", self.lang), "pickup"
        if n == "customer" or rules.mentions_customer(dest):
            if not self.job.get("address"):
                return None, "noAddress", "customer"
            return self.job["address"], label("customer", self.lang), "customer"
        if n == "home" or rules.is_home(dest):
            if not self.prof.home:
                return None, "noHome", "home"
            return self.prof.home, label("home", self.lang), "home"
        for saved in self.prof.places:
            if normalize(saved.name) == n:
                return saved.address, saved.name, "saved"
        return actions.with_city(dest, self.prof.city), dest, "spoken"

    # =============== v2: calls ===============
    def contacts(self) -> list[Contact]:
        return list(self.prof.contacts) or [Contact(**c) for c in DEMO_CONTACTS]

    def find_contacts(self, name: str) -> list[Contact]:
        n = normalize(name)
        if not n:
            return []
        if n == "customer" or rules.mentions_customer(name):
            phone = self.job.get("customer_phone")
            return [Contact(name=self.job.get("customer_name") or "Customer", phone=phone)] if phone else []
        # by sound, not spelling: "राहुल" finds "Rahul Sharma", "Shrayas" finds "Shreyas" (nlu/names.py)
        contacts = self.contacts()
        return [contacts[i] for i in match_names(name, [[c.name, *c.aliases] for c in contacts])]

    def _contact_step(self, intent: str, name: str | None, message: str | None = None) -> TurnResponse | Contact:
        """Who? -> 0 found / several (which one?) / exactly one (returned)."""
        ask_key = "askWhoCall" if intent == "call" else "askWhoMsg"
        if not name:
            return self.ask(ask_key, Pending(ask="who", intent=intent, message=message))  # type: ignore[arg-type]
        self.highlight = name
        found = self.find_contacts(name)
        if not found:
            if normalize(name) == "customer" or rules.mentions_customer(name):
                return self.say("noPhone", end=True)
            return self.ask("notFound", Pending(ask="who", intent=intent, message=message),  # type: ignore[arg-type]
                            {"name": name}, misses=self.ctx.misses + 1)
        if len(found) > 1:
            names = AND[self.lang].join(last_name(c) for c in found[:3])
            return self.ask("askWhich", Pending(ask="pick", intent=intent, options=found[:3], message=message),  # type: ignore[arg-type]
                            {"names": names})
        return found[0]

    def pick(self, p: Pending, text: str) -> TurnResponse | None:
        """Answer to 'कौन से: Kumar या Patil?'. None = not a pick, understand it normally."""
        words = rules.extract_place(text) or text
        hits = [p.options[i] for i in match_names(words, [[c.name, *c.aliases] for c in p.options])]
        if len(hits) != 1:
            return None
        self.intent = {"intent": p.intent, "contact": hits[0].name}
        return self._confirm_contact(p.intent or "call", hits[0], p.message)

    def _confirm_contact(self, intent: str, c: Contact, message: str | None) -> TurnResponse:
        self.highlight = c.name
        if intent == "call":
            q = render("confirmCall", self.lang, {"name": c.name})
            return self.out(q, pending=Pending(ask="confirm", intent="call", contact=c),
                            card=Card(icon="call", title=c.name, subtitle=pretty_phone(c.phone), question=q, hint=YES_NO_HINT))
        if not message:
            return self.ask("askMessage", Pending(ask="message", intent="message", contact=c))
        q = render("confirmMessage", self.lang, {"name": c.name, "message": message})
        return self.out(q, pending=Pending(ask="confirm", intent="message", contact=c, message=message),
                        card=Card(icon="telegram", title=c.name, subtitle=f"“{message}”", question=q, hint=YES_NO_HINT))

    def call(self, u: dict) -> TurnResponse:
        step = self._contact_step("call", u.get("contact"))
        return step if isinstance(step, TurnResponse) else self._confirm_contact("call", step, None)

    def call_now(self, c: Contact) -> TurnResponse:
        """After हाँ. Android: the app places the call itself. Website: the dialer opens with the number."""
        self.highlight = c.name
        if self.req.platform == "android":
            return self.say("callingNow", {"name": c.name}, action=actions.call(c.phone, c.name, auto=True), end=True)
        return self.say("callOpening", action=actions.call(c.phone, c.name), end=True)

    # =============== v3: book a ride (the rider taps Confirm in the cab app) ===============
    def ride(self, r: dict) -> TurnResponse:
        app = r.get("app") or "uber"
        name = actions.RIDE_APPS[app][0]
        if not r.get("destination"):  # "Uber kholo": just open it
            return self.say("rideOpenApp", {"app": name}, action=actions.ride(app, None, None), end=True)
        place, said, _ = self.resolve(r["destination"])
        if place is None:  # e.g. "ghar" without a saved home: say why, ask where to go
            return self.ask(said, Pending(ask="destination", intent="directions"))
        self.highlight = said
        q = render("confirmRide", self.lang, {"place": said, "app": name})
        # origin carries the spoken name for the card; destination the full place sent to the app
        return self.out(q, pending=Pending(ask="confirm", intent="ride", destination=place, origin=said, app=app),
                        card=Card(icon="ride", title=said, subtitle=name, question=q, hint=YES_NO_HINT))

    def ride_now(self, app: str, place: str | None, said: str | None) -> TurnResponse:
        name = actions.RIDE_APPS.get(app, actions.RIDE_APPS["uber"])[0]
        self.highlight = said or place
        return self.say("rideOpening", {"app": name}, action=actions.ride(app, place, said), end=True)

    # =============== v2: messages (Telegram, SMS fallback) ===============
    def message(self, u: dict) -> TurnResponse:
        known = getattr(self, "_known_contact", None)
        # the message must not repeat the person or the command ("मम्मी को बोलो खाना रख देना" -> "खाना रख देना");
        # "message Rahul" leaves nothing to send, so DriveSafe asks what to write
        text = clean_message(u.get("message"), known.name if known else u.get("contact"))
        if known:
            return self._confirm_contact("message", known, text)
        step = self._contact_step("message", u.get("contact"), text)
        if isinstance(step, TurnResponse):
            return step
        return self._confirm_contact("message", step, clean_message(text, step.name))

    def message_now(self, c: Contact, text: str) -> TurnResponse:
        """After हाँ. Android: the app sends an SMS itself. Website: Telegram opens with the text typed (tap Send)."""
        self.highlight = c.name
        if self.req.platform == "android":
            return self.say("smsSending", {"name": c.name}, action=actions.message(c.phone, c.name, text, auto_sms=True),
                            end=True)
        return self.say("messageOpening", action=actions.message(c.phone, c.name, text), end=True)


def last_name(c: Contact) -> str:
    parts = c.name.split()
    return parts[-1] if len(parts) > 1 else c.name


def pretty_phone(phone: str) -> str:
    """+919999900001 -> +91 99999 00001"""
    d = "".join(ch for ch in phone if ch.isdigit())
    if len(d) == 12 and d.startswith("91"):
        return f"+91 {d[2:7]} {d[7:]}"
    return phone


def combine_instructions(u: dict) -> dict:
    """Several instructions in one sentence -> ONE action (the most complete one).

    open maps + a place   -> route ("maps kholo aur Hinjewadi chalo")
    open maps + a search  -> search ("maps kholo aur ATM dikhao")
    search + a place      -> route with the searched kind as a stop ("petrol pump ke baad Hinjewadi")
    stops but no place    -> the last stop is where the rider is going
    """
    u = dict(u)
    u.setdefault("stops", [])
    u.setdefault("avoid", [])
    if u["intent"] == "open_maps" and u.get("destination"):
        u["intent"] = "directions"
    elif u["intent"] == "open_maps" and u.get("query"):
        u["intent"] = "search_nearby"
    if u["intent"] == "search_nearby" and u.get("destination"):
        u["intent"], u["stops"] = "directions", [u["query"]] + list(u["stops"]) if u.get("query") else list(u["stops"])
    if u["intent"] in _ROUTE_INTENTS and not u.get("destination") and u["stops"]:
        u["destination"], u["stops"] = u["stops"][-1], u["stops"][:-1]
    return u
