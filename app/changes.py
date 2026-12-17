import json
from uuid import uuid4

from sqlalchemy import update

from .models import CacheVersion, OutboxEvent


def record_change(db, event: str, data: dict):
    db.execute(update(CacheVersion).where(CacheVersion.id == 1).values(version=CacheVersion.version + 1))
    payload = {"event": event, "event_id": uuid4().hex, **data}
    db.add(OutboxEvent(payload=json.dumps(payload, ensure_ascii=False)))
