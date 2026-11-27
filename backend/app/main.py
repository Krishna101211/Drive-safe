"""DriveSafe API + website in one FastAPI process.

Run (Docker):   docker compose up --build        -> http://localhost:3000
Run (local):    cd backend && uvicorn app.main:app --reload --port 8000
"""
from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager
from dataclasses import dataclass
from pathlib import Path

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from . import __version__
from .api import router
from .config import Settings
from .nlu.llm import LlmNlu
from .services.db import Database
from .services.providers import GroqClient, SarvamClient
from .services.ratelimit import RateLimiter
from .services.speech import SpeechService
from .services.store import Caches, Events, Usage

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(levelname)s %(name)s: %(message)s")
log = logging.getLogger("drivesafe")


@dataclass
class Services:
    settings: Settings
    db: Database
    usage: Usage
    caches: Caches
    events: Events
    speech: SpeechService
    llm: LlmNlu
    limiter: RateLimiter
    http: httpx.AsyncClient


def build_services(settings: Settings, http: httpx.AsyncClient, db: Database) -> Services:
    usage, caches, events = Usage(db, settings.limits), Caches(db), Events(db)
    sarvam = SarvamClient(settings.sarvam_api_key, http, settings.sarvam_stt_model, settings.sarvam_tts_model) \
        if settings.sarvam_ready else None
    groq = GroqClient(settings.groq_api_key, http, settings.groq_stt_model, settings.groq_llm_model) \
        if settings.groq_ready else None
    return Services(
        settings=settings, db=db, usage=usage, caches=caches, events=events,
        speech=SpeechService(settings, sarvam, groq, usage, caches, events),
        llm=LlmNlu(groq, usage, caches, events, enabled=settings.nlu_llm),
        limiter=RateLimiter(), http=http,
    )


def default_db_url(settings: Settings) -> str:
    url = os.getenv("DATABASE_URL", "").strip()
    if url:
        return url
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    return f"sqlite+pysqlite:///{settings.data_dir / 'drivesafe.db'}"


def create_app(settings: Settings | None = None, http: httpx.AsyncClient | None = None,
               db: Database | None = None) -> FastAPI:
    settings = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        client = http or httpx.AsyncClient()
        database = db or Database(default_db_url(settings))
        database.init()
        app.state.svc = build_services(settings, client, database)
        s = app.state.svc
        log.info("DriveSafe %s | release %s | db %s | speech-to-text %s | voice %s | LLM fallback %s",
                 __version__, settings.release, database.kind, s.speech.stt_engines() or "browser only (key not set)",
                 "sarvam" if s.speech.tts_ready() else "device (key not set)", "on" if s.llm.enabled else "off")
        yield
        if http is None:
            await client.aclose()

    app = FastAPI(title="DriveSafe API", version=__version__, lifespan=lifespan,
                  docs_url="/api/docs", openapi_url="/api/openapi.json", redoc_url=None)
    if settings.allowed_origins:  # e.g. the Capacitor APK's https://localhost origin
        app.add_middleware(CORSMiddleware, allow_origins=list(settings.allowed_origins),
                           allow_methods=["GET", "POST"], allow_headers=["*"])
    app.include_router(router)

    static: Path = settings.static_dir
    if (static / "index.html").exists():
        app.mount("/", StaticFiles(directory=static, html=True), name="web")
    else:
        @app.get("/", include_in_schema=False)
        def no_web() -> JSONResponse:
            return JSONResponse({"message": "API is running. Build the website with `npm run build`, "
                                            "or run `npm run dev` and open http://localhost:5173", "docs": "/api/docs"})
    return app


app = create_app()
