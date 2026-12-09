"""Périmètre de collecte : fenêtre de dates et catégories suivies (réglages stockés dans app_settings)."""
import logging
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import AppSetting, Category, News, NewsCategory, NewsSummary

log = logging.getLogger(__name__)
TZ = ZoneInfo(settings.timezone)
WINDOW_KEY, FOLLOWED_KEY = "collect_window", "followed_categories"
DEFAULT_WINDOW = {"mode": "off", "hours": 24, "hour": 12}
MODES = ("off", "today", "hours", "since_yesterday")


def _get(db: Session, key: str, default):
    row = db.get(AppSetting, key)
    return row.value if row is not None and row.value is not None else default


def _put(db: Session, key: str, value) -> None:
    row = db.get(AppSetting, key)
    if row:
        row.value = value
    else:
        db.add(AppSetting(key=key, value=value))


# ---------- fenêtre de dates ----------
def get_window(db: Session) -> dict:
    return {**DEFAULT_WINDOW, **(_get(db, WINDOW_KEY, {}) or {})}


def set_window(db: Session, window: dict) -> dict:
    clean = {"mode": window.get("mode", "off"), "hours": int(window.get("hours", 24)), "hour": int(window.get("hour", 12))}
    _put(db, WINDOW_KEY, clean)
    return clean


def window_cutoff(window: dict, now: datetime | None = None) -> datetime | None:
    """Date (UTC) avant laquelle un article est ignoré ; None = pas de limite. Heures locales de Madagascar."""
    mode = window.get("mode", "off")
    if mode not in MODES or mode == "off":
        return None
    now = (now or datetime.now(timezone.utc)).astimezone(TZ)
    if mode == "today":
        cut = datetime.combine(now.date(), time.min, tzinfo=TZ)
    elif mode == "hours":
        cut = now - timedelta(hours=max(1, int(window.get("hours", 24))))
    else:  # since_yesterday : « depuis hier à 12 h »
        cut = datetime.combine(now.date() - timedelta(days=1), time(int(window.get("hour", 12))), tzinfo=TZ)
    return cut.astimezone(timezone.utc)


def outside_window(published_at: datetime | None, cutoff: datetime | None) -> bool:
    """Un article sans date n'est jamais écarté : on ne devine pas."""
    return bool(cutoff and published_at and published_at < cutoff)


# ---------- catégories suivies ----------
def followed_slugs(db: Session) -> list[str]:
    return list(_get(db, FOLLOWED_KEY, []) or [])


def followed_ids(db: Session) -> set[int]:
    slugs = followed_slugs(db)
    if not slugs:
        return set()
    return set(db.scalars(select(Category.id).where(Category.slug.in_(slugs), Category.is_active)))


def _restore_status(db: Session, news_ids_subquery) -> None:
    """Remet des articles en circulation : déjà résumés => enrichis ; sinon en attente de résumé."""
    done = select(NewsSummary.news_id).where(NewsSummary.status.in_(["ok", "insufficient_content"]))
    db.execute(update(News).where(News.id.in_(news_ids_subquery), News.id.in_(done)).values(processing_status="enriched"))
    db.execute(update(News).where(News.id.in_(news_ids_subquery), News.processing_status.in_(["out_of_scope", "pending_triage"]),
                                  News.content_text.isnot(None)).values(processing_status="extracted"))
    db.execute(update(News).where(News.id.in_(news_ids_subquery), News.processing_status.in_(["out_of_scope", "pending_triage"]))
               .values(processing_status="collected"))


def set_followed(db: Session, slugs: list[str]) -> list[str]:
    """Enregistre les catégories suivies et remet en circulation ce que le nouveau choix concerne."""
    valid = set(db.scalars(select(Category.slug).where(Category.is_active)))
    slugs = [s for s in dict.fromkeys(slugs) if s in valid]
    _put(db, FOLLOWED_KEY, slugs)
    db.flush()
    if not slugs:   # « toutes » : tout ce qui attendait un tri ou a été écarté pour sa catégorie revient
        pending = select(News.id).where(News.processing_status == "pending_triage")
        categorised = select(NewsCategory.news_id)
        _restore_status(db, pending)
        _restore_status(db, select(News.id).where(News.processing_status == "out_of_scope", News.id.in_(categorised)))
    else:           # ce qui avait été écarté mais appartient aux nouvelles catégories suivies revient
        ids = select(Category.id).where(Category.slug.in_(slugs))
        wanted = select(NewsCategory.news_id).where(NewsCategory.category_id.in_(ids))
        _restore_status(db, select(News.id).where(News.processing_status == "out_of_scope", News.id.in_(wanted)))
    db.commit()
    return slugs
