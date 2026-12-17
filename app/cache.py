import json
import logging
import os

from redis.exceptions import RedisError
from sqlalchemy import select

from .models import CacheVersion
from .redis_store import redis_client
from .storage import TopicStore


logger = logging.getLogger("forum.cache")
CACHE_TTL_SECONDS = int(os.getenv("CACHE_TTL_SECONDS", "60"))
if CACHE_TTL_SECONDS < 1:
    raise ValueError("CACHE_TTL_SECONDS должен быть положительным")


def topic_stats(db):
    version = db.scalar(select(CacheVersion.version).where(CacheVersion.id == 1))
    key = f"forum:stats:{version}"
    available = redis_client is not None
    if available:
        try:
            cached = redis_client.get(key)
            if cached is not None:
                return json.loads(cached), "HIT"
        except (RedisError, ValueError):
            available = False
            logger.warning("Cache unavailable, reading stats from SQLite")

    data = [dict(row) for row in TopicStore(db).stats()]
    if available:
        try:
            redis_client.setex(key, CACHE_TTL_SECONDS, json.dumps(data, ensure_ascii=False))
        except RedisError:
            available = False
            logger.warning("Cannot store stats in Redis cache")
    return data, "MISS" if available else "BYPASS"
