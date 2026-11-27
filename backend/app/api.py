"""HTTP API used by the website and the Android app. Interactive docs: /api/docs"""
from __future__ import annotations

import json
import time

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse, Response
from pydantic import ValidationError

from . import __version__
from .dialog.engine import run_turn
from .features import DEMO_JOB, features_for
from .languages import LANGS, spoken_lang
from .dialog import setup
from .schemas import (SetupAnswer, SetupResult, SpeakRequest, TranscribeResponse, TurnRequest, TurnResponse,
                      VoiceTurnResponse)
from .services.speech import MAX_BYTES, MAX_SECONDS, MIN_SECONDS, NoSpeech, Unavailable, wav_seconds

router = APIRouter(prefix="/api")


def _svc(request: Request):
    return request.app.state.svc


def _limit(request: Request, bucket: str, per_minute: int) -> None:
    ip = request.client.host if request.client else "unknown"
    if not _svc(request).limiter.allow(f"{bucket}:{ip}", per_minute):
        raise HTTPException(429, detail={"error": "too_many_requests", "fallback": "device"})


def _unavailable(e: Unavailable) -> JSONResponse:
    # 501 = feature needs a key that is not set; 503 = budget used up / provider down. Both: use the free fallback.
    status = 501 if e.reason == "key_not_set" else 503
    msg = "key not set" if status == 501 else "voice service unavailable"
    return JSONResponse({"error": e.reason, "message": msg, "tried": e.tried, "fallback": "device"}, status_code=status)


async def _read_audio(audio: UploadFile) -> bytes:
    data = await audio.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, detail={"error": "audio_too_large"})
    secs = wav_seconds(data)
    if secs is not None and secs < MIN_SECONDS:  # rejected BEFORE any paid call
        raise HTTPException(422, detail={"error": "too_short"})
    if secs is not None and secs > MAX_SECONDS:
        raise HTTPException(413, detail={"error": "audio_too_long"})
    if len(data) < 2000:
        raise HTTPException(422, detail={"error": "too_short"})
    return data


def _keyterms(raw: str | None) -> list[str]:
    try:
        terms = json.loads(raw) if raw else []
        return [str(t)[:64] for t in terms if str(t).strip()][:20] if isinstance(terms, list) else []
    except json.JSONDecodeError:
        return []


async def _turn(request: Request, req: TurnRequest) -> TurnResponse:
    svc = _svc(request)
    t0 = time.perf_counter()
    res = await run_turn(req, features=features_for(svc.settings.release), job=DEMO_JOB,
                         understand=svc.llm if svc.llm.enabled else None)
    outcome = "handoff" if res.action else ("end" if res.session == "end" else ("ask" if res.expect else "reply"))
    svc.events.log("turn", lang=req.lang, intent=res.intent.get("intent"), outcome=outcome, understood_by=res.understood_by,
                   latency_ms=int((time.perf_counter() - t0) * 1000))
    return res


@router.get("/health")
def health(request: Request) -> dict:
    return {"ok": True, "version": __version__, "database": _svc(request).db.kind}


@router.get("/v1/config")
def config(request: Request) -> dict:
    svc = _svc(request)
    s = svc.settings
    return {
        "release": s.release,
        "features": features_for(s.release),
        "languages": list(LANGS),
        "stt": {"order": svc.speech.stt_engines(), "sarvam": s.sarvam_ready, "groq": s.groq_ready},
        "tts": {"sarvam": svc.speech.tts_ready()},
        "nlu_llm": svc.llm.enabled,
        "budget": svc.usage.snapshot(),
        "demo_job": DEMO_JOB,
    }


@router.post("/v1/turn", response_model=TurnResponse)
async def turn(request: Request, req: TurnRequest) -> TurnResponse:
    """Text in (typed, or from the device's own speech engine) -> reply + action. The AI model understands it."""
    _limit(request, "turn", 60)
    return await _turn(request, req)


@router.post("/v1/transcribe", response_model=TranscribeResponse)
async def transcribe(request: Request, audio: UploadFile = File(...), lang: str = Form("hi"),
                     keyterms: str | None = Form(None)):
    """16 kHz mono WAV (0.3-15 s) -> text. Sarvam first, then Groq. 501/503 = use the device's free engine."""
    _limit(request, "stt", 20)
    data = await _read_audio(audio)
    try:
        r = await _svc(request).speech.transcribe(data, audio.content_type or "audio/wav",
                                                  lang if lang in LANGS else "hi", _keyterms(keyterms))
    except NoSpeech:
        raise HTTPException(422, detail={"error": "no_speech"})
    except Unavailable as e:
        return _unavailable(e)
    return TranscribeResponse(text=r.text, provider=r.provider, confidence=r.confidence, language=spoken_lang(r.language))


@router.post("/v1/voice-turn", response_model=VoiceTurnResponse)
async def voice_turn(request: Request, audio: UploadFile = File(...), request_json: str = Form("{}", alias="request")):
    """One round trip for mobile apps: audio + TurnRequest JSON -> transcript + reply + action."""
    _limit(request, "stt", 20)
    try:
        req = TurnRequest.model_validate_json(request_json or "{}")
    except ValidationError as e:
        raise HTTPException(422, detail={"error": "bad_request", "details": e.errors()[:3]})
    data = await _read_audio(audio)
    keyterms = [t for t in [req.profile.city, *(p.name for p in req.profile.places)] if t]
    try:
        r = await _svc(request).speech.transcribe(data, audio.content_type or "audio/wav", req.lang, keyterms)
    except NoSpeech:
        raise HTTPException(422, detail={"error": "no_speech"})
    except Unavailable as e:
        return _unavailable(e)
    res = await _turn(request, req.model_copy(update={"text": r.text, "event": "utterance", "spoken_lang": spoken_lang(r.language)}))
    return VoiceTurnResponse(**res.model_dump(), transcript=r.text, provider=r.provider, confidence=r.confidence)


@router.post("/v1/speak")
async def speak(request: Request, req: SpeakRequest):
    """Text -> WAV (Sarvam). Cached: the same sentence is only ever paid for once."""
    _limit(request, "tts", 40)
    try:
        wav, cached = await _svc(request).speech.speak(req.text.strip(), req.lang)
    except Unavailable as e:
        return _unavailable(e)
    return Response(wav, media_type="audio/wav", headers={"X-Cache": "hit" if cached else "miss",
                                                          "Cache-Control": "private, max-age=86400"})


@router.get("/v1/setup")
def setup_script(lang: str = "hi", platform: str = "android") -> dict:
    """The voice-led setup chat (design O2): questions in the rider's language + tap chips. Same for app and web."""
    return {"steps": setup.script(lang, platform)}


@router.post("/v1/setup/answer", response_model=SetupResult)
def setup_answer(request: Request, req: SetupAnswer, platform: str = "android") -> SetupResult:
    """What the rider said (or tapped) for one setup step -> the value + the next question. No API call needed."""
    _limit(request, "turn", 60)
    return setup.answer(req, platform)


@router.get("/v1/stats")
def stats(request: Request) -> dict:
    """Anonymous impact numbers for the last 7 days + today's budget."""
    svc = _svc(request)
    return {"budget": svc.usage.snapshot(), **svc.events.summary(7)}
