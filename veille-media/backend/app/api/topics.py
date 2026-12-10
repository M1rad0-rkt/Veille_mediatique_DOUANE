import math
from collections import Counter
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import exists, func, or_, select
from sqlalchemy.orm import joinedload, selectinload

from app.ai import get_provider
from app.ai.base import RateLimited
from app.core.config import settings
from app.core.deps import AdminUser, CurrentUser, DbSession
from app.models import Category, News, NewsCategory, Topic
from app.models.news import VISIBLE
from app.schemas.news import SourceMini
from app.schemas.topic import CategoryMini, DetachIn, TopicArticle, TopicOut, TopicPage
from app.services import topics as svc
from app.services.news import _read_exists

router = APIRouter(prefix="/topics", tags=["topics"])
TZ = ZoneInfo(settings.timezone)


def _members(db, topic_ids: list[int], user_id: int) -> dict[int, list[tuple[News, bool]]]:
    rows = db.execute(
        select(News, _read_exists(user_id).label("is_read")).where(News.topic_id.in_(topic_ids), VISIBLE)
        .options(joinedload(News.source), selectinload(News.category_links).joinedload(NewsCategory.category))
        .order_by(News.sort_date.desc())).unique().all()
    out: dict[int, list] = {}
    for n, rd in rows:
        out.setdefault(n.topic_id, []).append((n, rd))
    return out


def _out(topic: Topic, members: list[tuple[News, bool]]) -> TopicOut:
    sources = list({n.source.id: SourceMini(id=n.source.id, name=n.source.name) for n, _ in members}.values())
    count = Counter()
    info = {}
    for n, _ in members:
        for l in n.category_links:
            count[l.category.id] += 2 if l.is_primary else 1
            info[l.category.id] = l.category
    cats = [CategoryMini(id=i, slug=info[i].slug, name=info[i].name, color=info[i].color) for i, _ in count.most_common(3)]
    return TopicOut(
        id=topic.id, title=topic.title, status=topic.status,
        summary=topic.summary if topic.status == "ok" else None, key_points=topic.key_points if topic.status == "ok" else None,
        differences=topic.differences if topic.status == "ok" else None,
        article_count=len(members), latest_at=max(n.sort_date for n, _ in members), sources=sources, categories=cats,
        articles=[TopicArticle(id=n.id, title=n.title, url=n.url, source=SourceMini(id=n.source.id, name=n.source.name),
                               published_at=n.published_at, image_url=n.image_url, is_read=rd) for n, rd in members])


@router.get("", response_model=TopicPage)
def list_topics(db: DbSession, user: CurrentUser, q: str | None = None, source_id: int | None = None,
                category: str | None = None, date_from: date | None = None, date_to: date | None = None,
                page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=50)):
    """Sujets (au moins deux articles visibles), les plus récents d'abord."""
    agg = (select(News.topic_id.label("tid"), func.max(News.sort_date).label("latest"), func.count(News.id).label("n"))
           .where(VISIBLE, News.topic_id.isnot(None)).group_by(News.topic_id).having(func.count(News.id) >= 2).subquery())
    stmt = select(Topic, agg.c.latest).join(agg, agg.c.tid == Topic.id)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Topic.title.ilike(like), Topic.summary.ilike(like)))
    if source_id:
        stmt = stmt.where(exists().where(News.topic_id == Topic.id, VISIBLE, News.source_id == source_id))
    if category:
        stmt = stmt.where(exists().where(News.topic_id == Topic.id, VISIBLE, NewsCategory.news_id == News.id,
                                         NewsCategory.category_id == Category.id, Category.slug == category))
    if date_from:
        stmt = stmt.where(agg.c.latest >= datetime.combine(date_from, time.min, tzinfo=TZ))
    if date_to:
        stmt = stmt.where(agg.c.latest < datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=TZ))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.execute(stmt.order_by(agg.c.latest.desc()).limit(page_size).offset((page - 1) * page_size)).all()
    members = _members(db, [t.id for t, _ in rows], user.id)
    items = [_out(t, members[t.id]) for t, _ in rows if members.get(t.id)]
    return TopicPage(items=items, total=total, page=page, pages=max(1, math.ceil(total / page_size)))


def _get(db, topic_id: int, user_id: int) -> TopicOut:
    topic = db.get(Topic, topic_id)
    members = _members(db, [topic_id], user_id).get(topic_id, []) if topic else []
    if not topic or len(members) < 2:
        raise HTTPException(404, "Sujet introuvable")
    return _out(topic, members)


@router.get("/{topic_id}", response_model=TopicOut)
def topic_detail(topic_id: int, db: DbSession, user: CurrentUser):
    return _get(db, topic_id, user.id)


@router.post("/{topic_id}/detach", response_model=TopicOut | None)
def detach(topic_id: int, body: DetachIn, db: DbSession, admin: AdminUser):
    """Retire un article d'un sujet (regroupement erroné). Il ne sera plus regroupé automatiquement."""
    topic = db.get(Topic, topic_id)
    if not topic or not svc.detach_article(db, topic, body.news_id):
        raise HTTPException(404, "Article introuvable dans ce sujet")
    return _get(db, topic_id, admin.id) if db.get(Topic, topic_id) else None


@router.delete("/{topic_id}", status_code=204)
def dissolve(topic_id: int, db: DbSession, _admin: AdminUser):
    """Dissout le sujet : ses articles redeviennent indépendants et ne seront plus regroupés automatiquement."""
    topic = db.get(Topic, topic_id)
    if not topic:
        raise HTTPException(404, "Sujet introuvable")
    svc.dissolve(db, topic, block_regroup=True)


@router.post("/{topic_id}/regenerate", response_model=TopicOut)
def regenerate(topic_id: int, db: DbSession, admin: AdminUser):
    provider = get_provider()
    if provider is None:
        raise HTTPException(503, "IA non configurée : renseignez la clé API dans .env")
    topic = db.get(Topic, topic_id)
    if not topic:
        raise HTTPException(404, "Sujet introuvable")
    topic.attempts = 0
    try:
        svc.summarise_topic(db, topic, provider)
    except RateLimited:
        raise HTTPException(429, "Quota du fournisseur IA atteint, réessayez dans un instant")
    return _get(db, topic_id, admin.id)
