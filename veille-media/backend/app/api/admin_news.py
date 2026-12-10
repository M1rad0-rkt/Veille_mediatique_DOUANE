import math

from fastapi import APIRouter, HTTPException, Query

from app.core.deps import AdminUser, DbSession
from app.schemas.admin import AdminNewsPage, AdminNewsRow, ArchiveOlderIn, IdsIn, PurgeIn
from app.services import archive

router = APIRouter(prefix="/admin/news", tags=["admin-news"])


def _row(n) -> AdminNewsRow:
    links = sorted(n.category_links, key=lambda l: (not l.is_primary, l.category.position))
    return AdminNewsRow(
        id=n.id, title=n.title, url=n.url, source_name=n.source.name, published_at=n.published_at,
        collected_at=n.collected_at, processing_status=n.processing_status,
        summary_status=n.summary.status if n.summary else None, archived_at=n.archived_at, topic_id=n.topic_id,
        categories=[l.category.name for l in links])


@router.get("", response_model=AdminNewsPage)
def list_news(db: DbSession, _admin: AdminUser, scope: str = Query("active", pattern="^(active|archived|excluded)$"),
              q: str | None = None, source_id: int | None = None, page: int = Query(1, ge=1),
              page_size: int = Query(25, ge=1, le=100)):
    total, rows = archive.list_admin(db, scope, q, source_id, page, page_size)
    return AdminNewsPage(items=[_row(n) for n in rows], total=total, page=page,
                         pages=max(1, math.ceil(total / page_size)), counts=archive.counts(db))


@router.post("/archive")
def archive_news(body: IdsIn, db: DbSession, _admin: AdminUser):
    return {"count": archive.archive(db, body.ids)}


@router.post("/restore")
def restore_news(body: IdsIn, db: DbSession, _admin: AdminUser):
    return {"count": archive.restore(db, body.ids)}


@router.post("/archive-older")
def archive_older(body: ArchiveOlderIn, db: DbSession, _admin: AdminUser):
    return {"count": archive.archive_older(db, body.days, body.source_id)}


@router.post("/delete")
def delete_news(body: IdsIn, db: DbSession, _admin: AdminUser):
    """Suppression définitive. Seuls les articles archivés ou écartés sont supprimables ; les autres sont ignorés."""
    n = archive.delete_removable(db, body.ids, body.keep_memory)
    return {"count": n, "ignored": len(body.ids) - n}


@router.delete("/archive")
def empty_archive(db: DbSession, _admin: AdminUser, keep_memory: bool = True):
    return {"count": archive.empty_archive(db, keep_memory)}


@router.post("/purge")
def purge(body: PurgeIn, db: DbSession, _admin: AdminUser):
    """Repart de zéro. Demande de taper SUPPRIMER pour éviter tout accident."""
    if body.confirm.strip() != "SUPPRIMER":
        raise HTTPException(400, "Tapez SUPPRIMER pour confirmer")
    return archive.purge_all(db, body.keep_memory, body.clear_logs)
