"""HTTP API with fake Sarvam/Groq. Checks the hackathon rules and the 'save API calls' promises."""
from conftest import wav


def test_starts_without_any_key_and_says_key_not_set(make_client, fake):
    c = make_client(sarvam=False, groq=False)
    assert c.get("/api/health").json()["ok"] is True
    cfg = c.get("/api/v1/config").json()
    assert cfg["stt"]["order"] == [] and cfg["tts"]["sarvam"] is False and cfg["nlu_llm"] is False
    r = c.post("/api/v1/transcribe", files={"audio": ("a.wav", wav(1.0), "audio/wav")})
    assert r.status_code == 501 and r.json()["message"] == "key not set" and r.json()["fallback"] == "device"
    assert c.post("/api/v1/speak", json={"text": "नमस्ते"}).status_code == 501
    # the conversation itself never needs a key
    t = c.post("/api/v1/turn", json={"event": "start", "lang": "en"}).json()
    assert t["reply"] == "Tell me, what do you need?"
    r = c.post("/api/v1/turn", json={"text": "maps kholo", "lang": "hinglish", "context": t["context"]}).json()
    assert r["action"]["type"] == "open_maps" and r["understood_by"] == "rules"  # free rules work without any key
    assert fake.calls == {}


def test_sarvam_first_then_groq_when_sarvam_fails(make_client, fake):
    c = make_client()
    r = c.post("/api/v1/transcribe", data={"lang": "hi"}, files={"audio": ("a.wav", wav(1.0), "audio/wav")}).json()
    assert r["provider"] == "sarvam" and fake.n("speech-to-text") == 1 and fake.n("transcriptions") == 0
    fake.sarvam_stt = (429, {"error": {"message": "rate"}})
    r = c.post("/api/v1/transcribe", files={"audio": ("a.wav", wav(1.0), "audio/wav")}).json()
    assert r["provider"] == "groq" and fake.n("transcriptions") == 1


def test_silence_is_not_sent_to_a_second_engine(make_client, fake):
    c = make_client()
    fake.sarvam_stt = (200, {"transcript": ""})
    r = c.post("/api/v1/transcribe", files={"audio": ("a.wav", wav(1.0), "audio/wav")})
    assert r.status_code == 422 and fake.n("transcriptions") == 0


def test_too_short_audio_is_rejected_before_any_paid_call(make_client, fake):
    c = make_client()
    r = c.post("/api/v1/transcribe", files={"audio": ("a.wav", wav(0.1), "audio/wav")})
    assert r.status_code == 422 and fake.calls == {}


def test_daily_budget_moves_to_next_engine_then_to_device(make_client, fake):
    c = make_client(limits={"sarvam_stt_calls": 1, "groq_stt_calls": 1, "sarvam_tts_chars": 10, "groq_llm_calls": 0})
    send = lambda: c.post("/api/v1/transcribe", files={"audio": ("a.wav", wav(1.0), "audio/wav")})  # noqa: E731
    assert send().json()["provider"] == "sarvam"
    assert send().json()["provider"] == "groq"
    third = send()
    assert third.status_code == 503 and third.json()["fallback"] == "device"
    assert fake.n("speech-to-text") == 1 and fake.n("transcriptions") == 1
    budget = c.get("/api/v1/config").json()["budget"]
    assert budget["sarvam_stt_calls"]["left"] == 0


def test_speak_pays_once_per_sentence(make_client, fake):
    c = make_client()
    a = c.post("/api/v1/speak", json={"text": "कहाँ जाना है?", "lang": "hi"})
    b = c.post("/api/v1/speak", json={"text": "कहाँ जाना है?", "lang": "hi"})
    assert a.status_code == b.status_code == 200 and a.headers["content-type"] == "audio/wav"
    assert a.headers["x-cache"] == "miss" and b.headers["x-cache"] == "hit"
    assert fake.n("text-to-speech") == 1


def test_speak_budget_exhausted_falls_back(make_client, fake):
    c = make_client(limits={"sarvam_stt_calls": 5, "groq_stt_calls": 5, "sarvam_tts_chars": 5, "groq_llm_calls": 5})
    r = c.post("/api/v1/speak", json={"text": "रास्ता शुरू कर रहा हूँ।"})
    assert r.status_code == 503 and fake.n("text-to-speech") == 0


def test_full_conversation_over_http_model_understands(make_client, fake):
    c = make_client()
    profile = {"city": "Pune", "vehicle": "bike"}
    s = c.post("/api/v1/turn", json={"event": "start", "lang": "hinglish", "profile": profile}).json()
    assert s["expect"] == "request"
    fake.llm = {"intent": "directions", "destination": "Hinjewadi", "origin": None, "mode": "two_wheeler", "query": None}
    d = c.post("/api/v1/turn", json={"text": "mujhe bike se current location se Hinjewadi jaana hai", "lang": "hinglish",
                                      "context": s["context"], "profile": profile}).json()
    assert d["understood_by"] == "llm" and d["expect"] == "confirm" and d["ui"]["card"]["question"] == "Hinjewadi चलें?"
    y = c.post("/api/v1/turn", json={"text": "haan", "lang": "hinglish", "context": d["context"], "profile": profile}).json()
    assert y["action"]["type"] == "directions" and y["action"]["android_uri"].endswith("&mode=l") and y["session"] == "end"
    assert y["reply"] == "Hinjewadi का route शुरू कर रहा हूँ।" and y["ui"]["screen"] == "handoff"
    assert fake.n("chat/completions") == 1  # "haan" never calls the model
    # stop / cancel never call the model
    c.post("/api/v1/turn", json={"text": "cancel karo", "lang": "hinglish"})
    assert fake.n("chat/completions") == 1
    stats = c.get("/api/v1/stats").json()
    assert any(r["kind"] == "turn" and r["outcome"] == "handoff" for r in stats["rows"])


def test_model_failure_falls_back_to_free_rules(make_client, fake):
    c = make_client()
    fake.llm = {"not": "valid"}  # model answers garbage -> validated to "unknown" -> the free rules get a look
    r = c.post("/api/v1/turn", json={"text": "paas mein petrol pump dikhao", "lang": "hi"}).json()
    assert r["understood_by"] == "rules" and r["action"]["type"] == "search"
    r = c.post("/api/v1/turn", json={"text": "aaj mausam kaisa hai", "lang": "hi"}).json()
    assert r["understood_by"] == "none" and r["action"] is None  # nobody understood: never acted on
    c2 = make_client(limits={"sarvam_stt_calls": 5, "groq_stt_calls": 5, "sarvam_tts_chars": 50, "groq_llm_calls": 0})
    r2 = c2.post("/api/v1/turn", json={"text": "paas mein petrol pump dikhao", "lang": "hi"}).json()
    assert r2["understood_by"] == "rules" and r2["action"]["type"] == "search"  # budget used -> rules


def test_voice_turn_one_round_trip_for_android(make_client, fake):
    c = make_client()
    import json
    start = c.post("/api/v1/turn", json={"event": "start"}).json()
    fake.llm = {"intent": "directions", "destination": "शिवाजीनगर"}
    r = c.post("/api/v1/voice-turn", data={"request": json.dumps({"lang": "hi", "context": start["context"], "profile": {"city": "Pune"}})},
               files={"audio": ("a.wav", wav(1.2), "audio/wav")}).json()
    assert r["transcript"] == "शिवाजीनगर चलो" and r["provider"] == "sarvam"
    assert r["expect"] == "confirm" and r["ui"]["card"]["title"] == "शिवाजीनगर"  # understood + card in one round trip


def test_llm_answer_is_cached_so_the_same_sentence_never_costs_twice(make_client, fake):
    c = make_client()
    body = {"text": "arre bhai mujhe woh naya wala mall dikhao jo highway pe hai", "lang": "hinglish"}
    r1 = c.post("/api/v1/turn", json=body).json()
    r2 = c.post("/api/v1/turn", json=body).json()
    assert r1["understood_by"] == r2["understood_by"] == "llm"
    assert fake.n("chat/completions") == 1


def test_rate_limit_per_visitor(make_client, fake):
    c = make_client()
    codes = [c.post("/api/v1/turn", json={"event": "start"}).status_code for _ in range(62)]
    assert codes.count(429) == 2


def test_blank_env_values_fall_back_to_defaults(monkeypatch):
    from app.config import Settings
    for k in ["STT_ORDER", "TTS_PROVIDER", "STATIC_DIR", "DATA_DIR", "RELEASE", "SARVAM_API_KEY"]:
        monkeypatch.setenv(k, "")
    monkeypatch.setenv("GROQ_API_KEY", "your_groq_key_here")  # copied placeholder = not set
    s = Settings.from_env()
    assert s.stt_order == ("sarvam", "groq") and s.tts_provider == "sarvam" and s.release == "v2"
    assert str(s.static_dir).endswith("dist") and not s.sarvam_ready and not s.groq_ready


def test_model_stops_are_validated(make_client, fake):
    from app.nlu.llm import validate
    v = validate({"intent": "directions", "destination": "Hinjewadi", "stops": ["Baner", "Hinjewadi", "current location", 5, "Aundh", "Wakad", "Kothrud"]})
    assert v["stops"] == ["Baner", "Aundh", "Wakad"]  # no duplicate of the destination, no 'here', max 3
    assert validate({"intent": "fly", "stops": "Baner"})["intent"] == "unknown"


def test_groq_rate_limit_waits_once_then_rules_take_over(make_client, fake):
    import httpx
    c = make_client()
    original = fake.handler
    state = {"n": 0}

    def limited(request):
        if request.url.path.endswith("chat/completions"):
            state["n"] += 1
            return httpx.Response(429, headers={"retry-after": "0"}, json={"error": "rate"})
        return original(request)
    fake.handler = limited
    c.app.state.svc.http._transport = httpx.MockTransport(limited)
    r = c.post("/api/v1/turn", json={"text": "mujhe bike se Hinjewadi jaana hai", "lang": "hinglish"}).json()
    assert state["n"] == 2  # one retry only
    assert r["understood_by"] == "rules" and r["expect"] == "confirm"


# ---------- voice-led setup ----------
def test_setup_script_and_answers(make_client, fake):
    c = make_client()
    steps = c.get("/api/v1/setup?lang=hi&platform=android").json()["steps"]
    assert [s["id"] for s in steps] == ["language", "mic", "vehicle", "city", "overlay", "done"]
    assert steps[2]["question"] == "आप क्या चलाते हैं? बाइक या कार?"
    web = c.get("/api/v1/setup?lang=en&platform=web").json()["steps"]
    assert "overlay" not in [s["id"] for s in web]  # "stay on top" is app only
    ans = lambda step, text, lang="hi": c.post("/api/v1/setup/answer", json={"step": step, "text": text, "lang": lang}).json()  # noqa: E731
    v = ans("vehicle", "मैं बाइक चलाता हूँ")
    assert v["ok"] and v["value"] == "bike" and v["label"] == "बाइक ✓" and v["next_step"] == "city"
    assert ans("vehicle", "cab chalata hoon")["value"] == "car"
    city = ans("city", "पुणे में")
    assert city["value"] == "Pune" and city["label"] == "पुणे ✓" and city["next_step"] == "overlay"
    assert ans("city", "Bangalore", "en")["value"] == "Bengaluru"
    assert ans("city", "Satara", "en")["value"] == "Satara"  # any other town
    bad = ans("vehicle", "pata nahi")
    assert not bad["ok"] and bad["reply"] == "बाइक या कार बोलिए।" and bad["next_step"] == "vehicle"
    assert ans("language", "English")["value"] == "en"
    assert fake.calls == {}  # setup never calls Sarvam or Groq
