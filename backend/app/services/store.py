"""Budget guard, caches and anonymous event log, all on top of the database."""
from __future__ import annotations

import hashlib
import json
import logging
import threading
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from .db import Database, Event, LlmCache, TtsCache, UsageDaily

log = logging.getLogger("drivesafe.store")
IST = timezone(timedelta(hours=5, minutes=30))


def today_ist() -> date:
    return datetime.now(IST).date()


def sha(*parts: str) -> str:
    return hashlib.sha256("|".join(parts).encode()).hexdigest()


class Usage:
    """Daily budget per paid/free-tier API. try_consume() is checked BEFORE every external call."""

    def __init__(self, db: Database, limits: dict[str, int]):
        self.db, self.limits = db, limits
        self._lock = threading.Lock()  # one app process: a lock makes check-and-add atomic

    def try_consume(self, key: str, amount: int = 1) -> bool:
        limit = self.limits.get(key)
        if limit is None:
            return True
        with self._lock, self.db.session() as s:
            day = today_ist()
            row = s.get(UsageDaily, (day, key))
            used = row.used if row else 0
            if used + amount > limit:
                return False
            if row:
                row.used = used + amount
            else:
                s.add(UsageDaily(day=day, key=key, used=amount))
            s.commit()
            return True

    def snapshot(self) -> dict[str, dict[str, int]]:
        with self.db.session() as s:
            rows = {r.key: r.used for r in s.scalars(select(UsageDaily).where(UsageDaily.day == today_ist()))}
        return {k: {"used": rows.get(k, 0), "limit": lim, "left": max(0, lim - rows.get(k, 0))} for k, lim in self.limits.items()}


class Caches:
    def __init__(self, db: Database):
        self.db = db

    def get_tts(self, key: str) -> bytes | None:
        with self.db.session() as s:
            row = s.get(TtsCache, key)
            return row.audio if row else None

    def put_tts(self, key: str, lang: str, text: str, audio: bytes) -> None:
        self._put(TtsCache(key=key, lang=lang, text=text, audio=audio))

    def get_llm(self, key: str) -> dict | None:
        with self.db.session() as s:
            row = s.get(LlmCache, key)
            return json.loads(row.result) if row else None

    def put_llm(self, key: str, result: dict) -> None:
        self._put(LlmCache(key=key, result=json.dumps(result, ensure_ascii=False)))

    def _put(self, row) -> None:
        try:
            with self.db.session() as s:
                s.merge(row)
                s.commit()
        except IntegrityError:  # two requests stored the same thing at once: fine
            pass


class Events:
    """Anonymous counters only (no text, no audio). Never lets logging break a request."""

    def __init__(self, db: Database):
        self.db = db

    def log(self, kind: str, **fields) -> None:
        try:
            with self.db.session() as s:
                s.add(Event(kind=kind, **{k: (str(v)[:20] if isinstance(v, str) else v) for k, v in fields.items()}))
                s.commit()
        except Exception as e:  # noqa: BLE001
            log.warning("event not logged: %s", e.__class__.__name__)

    def summary(self, days: int = 7) -> dict:
        since = datetime.now(timezone.utc) - timedelta(days=days)
        with self.db.session() as s:
            q = (select(Event.kind, Event.outcome, Event.provider, func.count(), func.avg(Event.latency_ms))
                 .where(Event.ts >= since).group_by(Event.kind, Event.outcome, Event.provider))
            rows = [{"kind": k, "outcome": o, "provider": p, "count": c, "avg_latency_ms": round(a) if a is not None else None}
                    for k, o, p, c, a in s.execute(q)]
        return {"days": days, "rows": sorted(rows, key=lambda r: (r["kind"], -r["count"]))}
