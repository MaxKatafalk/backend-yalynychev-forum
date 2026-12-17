import asyncio
import logging
from contextlib import asynccontextmanager, suppress

from redis.exceptions import RedisError
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from .database import SessionLocal
from .models import OutboxEvent
from .redis_store import EVENT_STREAM, redis_client


logger = logging.getLogger("forum.broker")


def send_pending_events():
    with SessionLocal() as db:
        events = db.scalars(select(OutboxEvent).order_by(OutboxEvent.id).limit(100)).all()
        for event in events:
            redis_client.xadd(EVENT_STREAM, {"data": event.payload})
            db.delete(event)
        db.commit()


async def publish_events():
    while True:
        try:
            await asyncio.to_thread(send_pending_events)
        except (RedisError, SQLAlchemyError):
            logger.warning("Event delivery postponed, retrying")
        await asyncio.sleep(1)


@asynccontextmanager
async def lifespan(application):
    task = asyncio.create_task(publish_events()) if redis_client is not None else None
    try:
        yield
    finally:
        if task is not None:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task
