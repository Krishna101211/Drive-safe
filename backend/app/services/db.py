"""Database: PostgreSQL in Docker (DATABASE_URL), SQLite file when run locally without Docker.

Stores only what saves money or proves impact. No audio from riders, no transcripts, no personal data:
  usage_daily  - API calls / characters used today (daily budget guard)
  tts_cache    - spoken replies we already paid for (served free forever)
  llm_cache    - LLM answers for sentences we already understood once
  events       - anonymous counters for the impact metrics (intent, provider, outcome, latency)
"""
from __future__ import annotations

import logging
import time
from datetime import date, datetime, timezone

from sqlalchemy import Date, DateTime, Integer, LargeBinary, String, Text, create_engine, func, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker
from sqlalchemy.pool import StaticPool

log = logging.getLogger("drivesafe.db")


class Base(DeclarativeBase):
    pass


class UsageDaily(Base):
    __tablename__ = "usage_daily"
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    key: Mapped[str] = mapped_column(String(40), primary_key=True)
    used: Mapped[int] = mapped_column(Integer, default=0)


class TtsCache(Base):
    __tablename__ = "tts_cache"
    key: Mapped[str] = mapped_column(String(64), primary_key=True)  # sha256(model|lang|text)
    lang: Mapped[str] = mapped_column(String(10))
    text: Mapped[str] = mapped_column(Text)
    audio: Mapped[bytes] = mapped_column(LargeBinary)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class LlmCache(Base):
    __tablename__ = "llm_cache"
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    result: Mapped[str] = mapped_column(Text)  # JSON
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Event(Base):
    __tablename__ = "events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), index=True)
    kind: Mapped[str] = mapped_column(String(20))  # turn | stt | tts | llm
    lang: Mapped[str | None] = mapped_column(String(10), nullable=True)
    provider: Mapped[str | None] = mapped_column(String(20), nullable=True)
    intent: Mapped[str | None] = mapped_column(String(20), nullable=True)
    outcome: Mapped[str | None] = mapped_column(String(20), nullable=True)
    understood_by: Mapped[str | None] = mapped_column(String(10), nullable=True)
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)


def _make_engine(url: str) -> Engine:
    if url.startswith("sqlite"):
        kw: dict = {"connect_args": {"check_same_thread": False}}
        if ":memory:" in url:
            kw["poolclass"] = StaticPool
        return create_engine(url, **kw)
    return create_engine(url, pool_pre_ping=True, pool_size=5, max_overflow=5)


class Database:
    def __init__(self, url: str, fallback_url: str = "sqlite+pysqlite:///:memory:"):
        self.url, self.fallback_url = url, fallback_url
        self.engine: Engine = _make_engine(url)
        self._sessions = sessionmaker(self.engine, expire_on_commit=False)

    @property
    def kind(self) -> str:
        return self.engine.dialect.name  # "postgresql" or "sqlite"

    def init(self, retries: int = 10, wait_s: float = 1.0) -> None:
        """Create tables. If the database never answers, fall back so the app still starts."""
        for attempt in range(1, retries + 1):
            try:
                with self.engine.connect() as c:
                    c.execute(text("SELECT 1"))
                Base.metadata.create_all(self.engine)
                log.info("database ready (%s)", self.kind)
                return
            except Exception as e:  # noqa: BLE001 - any connection problem
                log.warning("database not ready (attempt %d/%d): %s", attempt, retries, e.__class__.__name__)
                time.sleep(wait_s)
        log.error("database unreachable, using a temporary in-memory database (data is lost on restart)")
        self.engine = _make_engine(self.fallback_url)
        self._sessions = sessionmaker(self.engine, expire_on_commit=False)
        Base.metadata.create_all(self.engine)

    def session(self) -> Session:
        return self._sessions()
