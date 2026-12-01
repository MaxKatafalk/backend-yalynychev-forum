import json
from collections import deque
from threading import Lock


class ForumEvents:
    def __init__(self):
        self.lock = Lock()
        self.version = 0
        self.events = deque(maxlen=100)

    def publish(self, action: str, topic_id: int, title: str = ""):
        data = json.dumps({"action": action, "topic_id": topic_id, "title": title}, ensure_ascii=False)
        with self.lock:
            self.version += 1
            self.events.append((self.version, data))

    def current_version(self):
        with self.lock:
            return self.version

    def after(self, version: int):
        with self.lock:
            return [(number, data) for number, data in self.events if number > version]
