"""Gestion des actualités : archiver, restaurer, supprimer, vider l'archive, repartir de zéro.

Règle d'or : supprimer un article ne doit pas le faire revenir à la prochaine collecte. On garde donc, par défaut,
l'empreinte de son adresse (table seen_urls) : le collecteur la reconnaît comme « déjà vue »."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models import CollectionLog, News, NewsCategory, SeenUrl, Source, Topic
from app.models.news import HIDDEN_STATUSES, VISIBLE

SCOPES = ("active", "archived", "excluded")


def scope_condition(scope: str):
    if scope == "archived":
        return News.archived_at.isnot(None)
    if scope == "excluded":      # écartés par le périmètre (dates ou thèmes) ou en attente de tri
        return and_(News.archived_at.is_(None), News.duplicate_of_id.is_(None), News.processing_status.in_(HIDDEN_STATUSES))
    return VISIBLE


def counts(db: Session) -> dict:
    return {s: db.scalar(select(func.count()).select_from(News).where(scope_condition(s))) or 0 for s in SCOPES}


def list_admin(db: Session, scope: str, q: str | None, source_id: int | None, page: int, page_size: int):
    conds = [scope_condition(scope)]
    if q:
        conds.append(News.title.ilike(f"%{q.strip()}%"))
    if source_id:
        conds.append(News.source_id == source_id)
    total = db.scalar(select(func.count()).select_from(News).where(*conds)) or 0
    rows = db.scalars(
        select(News).where(*conds).order_by(News.sort_date.desc()).limit(page_size).offset((page - 1) * page_size)
        .options(joinedload(News.source), joinedload(News.summary),
                 selectinload(News.category_links).joinedload(NewsCategory.category))).unique().all()
    return total, rows


def archive(db: Session, ids: list[int]) -> int:
    res = db.execute(update(News).where(News.id.in_(ids), News.archived_at.is_(None)).values(archived_at=func.now()))
    db.commit()
    return res.rowcount


def restore(db: Session, ids: list[int]) -> int:
    res = db.execute(update(News).where(News.id.in_(ids), News.archived_at.isnot(None)).values(archived_at=None))
    db.commit()
    return res.rowcount


def archive_older(db: Session, days: int, source_id: int | None = None) -> int:
    """Archive les articles du fil plus anciens que N jours (selon leur date de publication, ou de collecte à défaut)."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    conds = [VISIBLE, News.sort_date < cutoff]
    if source_id:
        conds.append(News.source_id == source_id)
    res = db.execute(update(News).where(*conds).values(archived_at=func.now()))
    db.commit()
    return res.rowcount


def _remember_and_delete(db: Session, where, keep_memory: bool) -> int:
    if keep_memory:
        rows = select(News.url_hash, News.source_id).where(where)
        db.execute(pg_insert(SeenUrl).from_select(["url_hash", "source_id"], rows).on_conflict_do_nothing())
    # Les liens (catégories, résumés, favoris, historique) partent avec l'article (ON DELETE CASCADE).
    res = db.execute(delete(News).where(where).execution_options(synchronize_session=False))
    return res.rowcount


def delete_removable(db: Session, ids: list[int], keep_memory: bool = True) -> int:
    """Supprime définitivement, mais seulement des articles archivés ou écartés : un article du fil doit d'abord être archivé."""
    removable = or_(News.archived_at.isnot(None), News.processing_status.in_(HIDDEN_STATUSES))
    n = _remember_and_delete(db, and_(News.id.in_(ids), removable), keep_memory)
    db.commit()
    return n


def empty_archive(db: Session, keep_memory: bool = True) -> int:
    n = _remember_and_delete(db, News.archived_at.isnot(None), keep_memory)
    db.commit()
    return n


def purge_all(db: Session, keep_memory: bool = True, clear_logs: bool = False) -> dict:
    """Repart de zéro : supprime TOUTES les actualités et les sujets. Sources, catégories, utilisateurs et réglages restent.
    Sans mémoire (keep_memory=False), ce qui est encore dans les flux des médias sera recollecté."""
    n = _remember_and_delete(db, News.id.isnot(None), keep_memory)
    db.execute(delete(Topic))
    # Sans cela, un flux « inchangé » (HTTP 304) n'apporterait rien à la prochaine collecte.
    db.execute(update(Source).values(etag=None, last_modified=None, consecutive_failures=0, last_error=None))
    if clear_logs:
        db.execute(delete(CollectionLog))
    db.commit()
    return {"deleted": n, "kept_memory": keep_memory}
