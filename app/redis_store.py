import os

from redis import Redis


REDIS_URL = os.getenv("REDIS_URL", "")
redis_client = Redis.from_url(
    REDIS_URL, decode_responses=True, socket_connect_timeout=1, socket_timeout=2,
) if REDIS_URL else None
EVENT_STREAM = "forum:events"
