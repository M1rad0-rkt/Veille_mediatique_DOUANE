from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.news import SourceMini


class CategoryMini(BaseModel):
    id: int
    slug: str
    name: str
    color: str


class TopicArticle(BaseModel):
    id: int
    title: str
    url: str
    source: SourceMini
    published_at: datetime | None
    image_url: str | None
    is_read: bool


class TopicOut(BaseModel):
    id: int
    title: str
    status: str                       # pending | ok | insufficient_content | failed
    summary: str | None
    key_points: list[str] | None
    differences: str | None           # ce qui diffère d'un média à l'autre
    article_count: int
    latest_at: datetime
    sources: list[SourceMini]
    categories: list[CategoryMini]
    articles: list[TopicArticle]


class TopicPage(BaseModel):
    items: list[TopicOut]
    total: int
    page: int
    pages: int


class DetachIn(BaseModel):
    news_id: int = Field(ge=1)
