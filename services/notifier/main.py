import json
import os
import time

from redis import Redis
from redis.exceptions import RedisError, ResponseError


STREAM = "forum:events"
GROUP = "forum-notifiers"
CONSUMER = "notifier"
client = Redis.from_url(
    os.environ["REDIS_URL"], decode_responses=True, socket_connect_timeout=1, socket_timeout=5,
)


def consume():
    try:
        client.xgroup_create(STREAM, GROUP, id="0", mkstream=True)
    except ResponseError as error:
        if "BUSYGROUP" not in str(error):
            raise
    pending = True
    while True:
        batches = client.xreadgroup(
            GROUP, CONSUMER, {STREAM: "0" if pending else ">"}, count=100, block=1000,
        )
        entries = batches[0][1] if batches else []
        if not entries:
            pending = False
            continue
        for event_id, fields in entries:
            print("Event received: " + json.dumps(json.loads(fields["data"]), ensure_ascii=True), flush=True)
            client.xack(STREAM, GROUP, event_id)


if __name__ == "__main__":
    while True:
        try:
            consume()
        except RedisError:
            print("Redis unavailable, reconnecting in one second", flush=True)
            time.sleep(1)
