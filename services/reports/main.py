import logging
import sys
from time import perf_counter

from fastapi import FastAPI, Request
from pydantic import BaseModel, Field


logging.basicConfig(level=logging.INFO, format="%(message)s", stream=sys.stdout)
logger = logging.getLogger("reports.requests")
app = FastAPI(title="Отчёты форума")


class MessageData(BaseModel):
    author: str
    text: str


class ReportData(BaseModel):
    topic_id: int = Field(gt=0)
    title: str
    messages: list[MessageData]


@app.middleware("http")
async def log_request(request: Request, call_next):
    started = perf_counter()
    code = 500
    try:
        response = await call_next(request)
        code = response.status_code
        return response
    finally:
        logger.info("%s %s %d %.1fms", request.method, request.url.path, code, (perf_counter() - started) * 1000)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/reports")
def report(data: ReportData):
    authors = {message.author for message in data.messages}
    return {
        "topic_id": data.topic_id,
        "title": data.title,
        "message_count": len(data.messages),
        "author_count": len(authors),
    }
