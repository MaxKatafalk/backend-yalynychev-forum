import json
import os
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from fastapi import HTTPException


def create_report(topic, messages):
    url = os.getenv("REPORTS_URL", "http://localhost:8001").rstrip("/")
    data = {
        "topic_id": topic.id,
        "title": topic.title,
        "messages": [{"author": message.author, "text": message.text} for message in messages],
    }
    request = Request(
        url + "/reports", data=json.dumps(data).encode("utf-8"),
        headers={"Content-Type": "application/json"}, method="POST",
    )
    try:
        with urlopen(request, timeout=3) as response:
            report = json.load(response)
        if not isinstance(report, dict) or report.get("topic_id") != topic.id:
            raise ValueError("Некорректный отчёт")
        return report
    except (HTTPError, URLError, TimeoutError, OSError, ValueError):
        raise HTTPException(
            status_code=503,
            detail={"error": "Сервис отчётов временно недоступен", "field": "reports"},
        ) from None
