import os
import threading
import unittest
from uuid import uuid4

import httpx


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = httpx.Client(
            base_url=os.getenv("TEST_BASE_URL", "http://localhost:8080"),
            timeout=10, trust_env=False,
        )
        self.username = "test_" + uuid4().hex[:12]
        self.password = "Api-test-pass-123"
        self.auth = (self.username, self.password)
        response = self.client.post("/auth/register", json={
            "username": self.username, "password": self.password,
        })
        self.assertEqual(response.status_code, 201, response.text)
        self.user_id = response.json()["id"]
        self.topics = []

    def tearDown(self):
        for topic_id in self.topics:
            self.client.delete(f"/api/topics/{topic_id}", auth=self.auth)
        self.client.close()

    def create_topic(self, title="Тема для API-теста"):
        response = self.client.post("/api/topics", auth=self.auth, json={
            "title": title, "author": "Иван", "owner_id": 999999,
        })
        self.assertEqual(response.status_code, 201, response.text)
        topic = response.json()
        self.topics.append(topic["id"])
        return topic

    def test_create_topic(self):
        topic = self.create_topic()
        self.assertEqual(topic["owner_id"], self.user_id)
        response = self.client.get(f"/api/topics/{topic['id']}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), topic)

    def test_missing_topic_returns_404(self):
        topic = self.create_topic()
        path = f"/api/topics/{topic['id']}"
        self.assertEqual(self.client.delete(path, auth=self.auth).status_code, 204)
        self.topics.remove(topic["id"])
        response = self.client.get(path)
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["error"], "Тема не найдена")

    def test_changes_without_login_return_401(self):
        response = self.client.post("/api/topics", json={"title": "Без входа", "author": "Иван"})
        self.assertEqual(response.status_code, 401)
        topic = self.create_topic()
        path = f"/api/topics/{topic['id']}"
        self.assertEqual(self.client.patch(path, json={"title": "Изменение"}).status_code, 401)
        self.assertEqual(self.client.delete(path).status_code, 401)
        self.assertEqual(self.client.get(path).json()["title"], topic["title"])

    def test_another_user_cannot_change_topic(self):
        topic = self.create_topic()
        other = {"username": "test_" + uuid4().hex[:12], "password": self.password}
        self.assertEqual(self.client.post("/auth/register", json=other).status_code, 201)
        auth = (other["username"], other["password"])
        path = f"/api/topics/{topic['id']}"
        self.assertEqual(self.client.patch(path, auth=auth, json={"title": "Чужая тема"}).status_code, 403)
        self.assertEqual(self.client.delete(path, auth=auth).status_code, 403)
        self.assertEqual(self.client.get(path).json()["title"], topic["title"])

    def test_empty_title_returns_400(self):
        response = self.client.post("/api/topics", auth=self.auth, json={"title": "   ", "author": "Иван"})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["field"], "title")

    def test_report_uses_second_service(self):
        topic = self.create_topic()
        path = f"/api/topics/{topic['id']}"
        for message in ["Первое сообщение", "Второе сообщение"]:
            response = self.client.post(path + "/messages", auth=self.auth, json={"author": "Иван", "text": message})
            self.assertEqual(response.status_code, 201)
        response = self.client.get(path + "/report")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["topic_id"], topic["id"])
        self.assertEqual(response.json()["message_count"], 2)
        self.assertEqual(response.json()["author_count"], 1)

    def test_page_and_api_through_proxy(self):
        page = self.client.get("/")
        self.assertEqual(page.status_code, 200)
        self.assertIn("text/html", page.headers["content-type"])
        self.assertIn("script-src 'self'", page.headers["content-security-policy"])
        for path in ["/health", "/api/topics", "/docs", "/static/app.js", "/static/style.css"]:
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200, path)
            self.assertEqual(response.headers["x-content-type-options"], "nosniff")

    def test_jwt_login(self):
        response = self.client.post("/auth/login", json={"username": self.username, "password": self.password})
        self.assertEqual(response.status_code, 200)
        token = response.json()["access_token"]
        response = self.client.get("/auth/me", headers={"Authorization": "Bearer " + token})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["id"], self.user_id)
        self.assertNotIn("password_hash", response.json())
        response = self.client.get("/auth/me", headers={"Authorization": "Bearer invalid-token"})
        self.assertEqual(response.status_code, 401)

    def test_stats_cache_invalidation(self):
        topic = self.create_topic()
        path = "/api/topics/stats"
        first = self.client.get(path)
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.headers["x-cache"], "MISS")
        second = self.client.get(path)
        self.assertEqual(second.headers["x-cache"], "HIT")
        self.assertEqual(second.json(), first.json())
        response = self.client.post(f"/api/topics/{topic['id']}/messages", auth=self.auth, json={"author": "Иван", "text": "Для статистики"})
        self.assertEqual(response.status_code, 201)
        fresh = self.client.get(path)
        self.assertEqual(fresh.headers["x-cache"], "MISS")
        row = next(row for row in fresh.json() if row["topic_id"] == topic["id"])
        self.assertEqual(row["message_count"], 1)
        self.assertEqual(self.client.get(path).headers["x-cache"], "HIT")
        response = self.client.patch(f"/api/topics/{topic['id']}", auth=self.auth, json={"title": "Новое название статистики"})
        self.assertEqual(response.status_code, 200)
        updated = self.client.get(path)
        self.assertEqual(updated.headers["x-cache"], "MISS")
        self.assertTrue(any(row["title"] == "Новое название статистики" for row in updated.json()))
        self.assertEqual(self.client.delete(f"/api/topics/{topic['id']}", auth=self.auth).status_code, 204)
        self.topics.remove(topic["id"])
        removed = self.client.get(path)
        self.assertEqual(removed.headers["x-cache"], "MISS")
        self.assertFalse(any(row["topic_id"] == topic["id"] for row in removed.json()))

    def test_sse_through_proxy(self):
        title = "SSE-" + uuid4().hex
        ready = threading.Event()
        received = []
        errors = []

        def listen():
            try:
                with httpx.Client(base_url=str(self.client.base_url), trust_env=False, timeout=5) as client:
                    with client.stream("GET", "/api/events") as response:
                        if response.status_code != 200 or "text/event-stream" not in response.headers.get("content-type", ""):
                            errors.append("SSE не открылся")
                            return
                        ready.set()
                        for line in response.iter_lines():
                            if title in line:
                                received.append(line)
                                return
            except Exception as error:
                errors.append(str(error))
            finally:
                ready.set()

        thread = threading.Thread(target=listen, daemon=True)
        thread.start()
        self.assertTrue(ready.wait(5), "SSE не открылся вовремя")
        self.create_topic(title)
        thread.join(6)
        self.assertFalse(thread.is_alive(), "SSE-событие не пришло вовремя")
        self.assertFalse(errors, errors)
        self.assertTrue(received, "Nginx не передал SSE-событие")


if __name__ == "__main__":
    unittest.main()
