from datetime import date, datetime

from typing import Literal

from pydantic import BaseModel, Field


class CategoryCount(BaseModel):
    slug: str
    name: str
    color: str
    count: int


class DailyCount(BaseModel):
    day: date
    count: int


class DashboardOut(BaseModel):
    total_news: int
    today_news: int
    unread_news: int
    active_sources: int
    last_sync: datetime | None
    by_category: list[CategoryCount]
    daily_series: list[DailyCount]


class AdminDashboardOut(DashboardOut):
    users_count: int
    sources_in_error: int
    pending_ai: int
    summaries_failed: int


class CollectionLogOut(BaseModel):
    id: int
    source_id: int
    source_name: str
    started_at: datetime
    ended_at: datetime | None
    status: str
    found: int
    new: int
    duplicates: int
    errors: int
    message: str | None


class AiInfo(BaseModel):
    provider: str
    model: str | None
    configured: bool


class AgentStatusOut(BaseModel):
    sources: list["AgentSourceStatus"]
    worker_last_seen: datetime | None = None
    worker_alive: bool = False
    pending_requests: int = 0
    pending_ai: int = 0
    ai: AiInfo


class AgentSourceStatus(BaseModel):
    id: int
    name: str
    is_active: bool
    status: str
    last_success_at: datetime | None
    last_error: str | None
    consecutive_failures: int
    interval_minutes: int


AgentStatusOut.model_rebuild()


class CollectRequestIn(BaseModel):
    source_id: int | None = None   # None = toutes les sources actives


class CollectWindow(BaseModel):
    """Période collectée : off = sans limite ; today = depuis minuit ; hours = les N dernières heures ;
    since_yesterday = depuis hier à l'heure indiquée (ex. 12 h, comme une revue de presse quotidienne)."""
    mode: Literal["off", "today", "hours", "since_yesterday"] = "off"
    hours: int = Field(default=24, ge=1, le=168)
    hour: int = Field(default=12, ge=0, le=23)


class SettingsOut(BaseModel):
    default_interval_minutes: int
    collect_window: CollectWindow
    followed_category_slugs: list[str]          # vide = toutes les catégories


class SettingsIn(BaseModel):
    default_interval_minutes: int | None = Field(default=None, ge=5, le=1440)
    apply_to_all_sources: bool = False
    collect_window: CollectWindow | None = None
    followed_category_slugs: list[str] | None = None


class ProbeOut(BaseModel):
    robots_ok: bool | None
    feed_url: str | None
    feed_items: int
    sitemap_url: str | None
    recommended_type: str | None
    notes: list[str]
    applied: bool


# ---- Gestion des actualités ----
class AdminNewsRow(BaseModel):
    id: int
    title: str
    url: str
    source_name: str
    published_at: datetime | None
    collected_at: datetime
    processing_status: str
    summary_status: str | None
    archived_at: datetime | None
    topic_id: int | None
    categories: list[str]


class AdminNewsPage(BaseModel):
    items: list[AdminNewsRow]
    total: int
    page: int
    pages: int
    counts: dict[str, int]


class IdsIn(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=1000)
    keep_memory: bool = True            # utilisé seulement par la suppression


class ArchiveOlderIn(BaseModel):
    days: int = Field(ge=1, le=3650)
    source_id: int | None = None


class PurgeIn(BaseModel):
    confirm: str
    keep_memory: bool = True
    clear_logs: bool = False
