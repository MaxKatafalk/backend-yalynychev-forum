from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, SecretStr, StringConstraints, field_validator, model_validator
from pydantic_core import PydanticCustomError


Title = Annotated[str, StringConstraints(strict=True, strip_whitespace=True, min_length=1, max_length=200)]
Author = Annotated[str, StringConstraints(strict=True, strip_whitespace=True, min_length=1, max_length=100)]
MessageText = Annotated[str, StringConstraints(strict=True, strip_whitespace=True, min_length=1, max_length=5000)]
TopicStatus = Literal["open", "closed"]

class TopicCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    owner_id: int | None = Field(default=None, exclude=True, description="Назначается сервером")
    title: Title = Field(description="Заголовок темы", examples=["Обсуждение Python"])
    author: Author = Field(description="Имя автора", examples=["Иван"])
    status: TopicStatus = Field(default="open", description="Открыта или закрыта")

class TopicPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Title | None = None
    author: Author | None = None
    status: TopicStatus | None = None

    @field_validator("title", "author", "status", mode="before")
    @classmethod
    def reject_null(cls, value):
        if value is None:
            raise PydanticCustomError("null_not_allowed", "Поле не может быть null")
        return value

    @model_validator(mode="after")
    def require_changes(self):
        if not self.model_fields_set:
            raise PydanticCustomError("empty_patch", "Передайте хотя бы одно поле для обновления")
        return self

class Topic(TopicCreate):
    model_config = ConfigDict(extra="forbid", frozen=True, from_attributes=True)

    owner_id: int | None = None
    id: int = Field(gt=0, description="Идентификатор, назначенный сервером")

class TopicListQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")

    limit: int = Field(default=10, ge=1, le=100, description="Размер страницы")
    offset: int = Field(default=0, ge=0, description="Сколько подходящих тем пропустить")
    order: Literal["asc", "desc"] = Field(default="asc", description="Порядок тем по идентификатору")
    author: Author | None = Field(default=None, description="Точное имя автора с учётом регистра")
    status: TopicStatus | None = Field(default=None, description="Фильтр по статусу")
    q: Title | None = Field(default=None, description="Часть заголовка без учёта регистра")


class TopicStats(BaseModel):
    topic_id: int = Field(gt=0, description="Идентификатор темы")
    title: str = Field(description="Заголовок темы")
    message_count: int = Field(ge=0, description="Количество сообщений")


class MessageCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    owner_id: int | None = Field(default=None, exclude=True, description="Назначается сервером")
    author: Author = Field(description="Имя автора", examples=["Иван"])
    text: MessageText = Field(description="Текст сообщения", examples=["Привет всем!"])


class Message(MessageCreate):
    model_config = ConfigDict(extra="forbid", frozen=True, from_attributes=True)

    owner_id: int | None = None
    id: int = Field(gt=0, description="Идентификатор сообщения")
    topic_id: int = Field(gt=0, description="Идентификатор темы")
    created_at: datetime = Field(description="Дата создания в UTC")


class UserRegister(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: Annotated[str, StringConstraints(
        strict=True, strip_whitespace=True, min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_.-]+$"
    )]
    password: SecretStr = Field(min_length=8, max_length=128)


class UserLogin(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str
    password: SecretStr


class AccessToken(BaseModel):
    access_token: str


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    role: Literal["user", "admin"]


class ErrorResponse(BaseModel):
    error: str
    field: str

class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
