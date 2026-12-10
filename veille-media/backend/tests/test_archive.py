"""Gestion des actualités : archive, suppression sans recollecte, remise à zéro."""
from sqlalchemy import func, select

from app.models import News, SeenUrl, Source, Topic
from app.services import ingest


def _ids(*news):
    return {"ids": [n.id for n in news]}


def test_archive_hides_from_feed_and_restore_brings_back(client, make_news, admin_headers):
    a, b, c = make_news("Un"), make_news("Deux"), make_news("Trois")
    assert client.post("/api/admin/news/archive", json=_ids(a, b), headers=admin_headers).json() == {"count": 2}

    assert client.get("/api/news", headers=admin_headers).json()["total"] == 1                    # fil : seulement « Trois »
    active = client.get("/api/admin/news?scope=active", headers=admin_headers).json()
    archived = client.get("/api/admin/news?scope=archived", headers=admin_headers).json()
    assert [r["title"] for r in active["items"]] == ["Trois"]
    assert {r["title"] for r in archived["items"]} == {"Un", "Deux"}
    assert archived["counts"] == {"active": 1, "archived": 2, "excluded": 0}

    assert client.post("/api/admin/news/restore", json=_ids(a), headers=admin_headers).json() == {"count": 1}
    assert client.get("/api/news", headers=admin_headers).json()["total"] == 2


def test_delete_needs_archive_first_and_is_remembered(client, db, make_news, admin_headers):
    live, old = make_news("Dans le fil"), make_news("Ancien")
    client.post("/api/admin/news/archive", json=_ids(old), headers=admin_headers)

    res = client.post("/api/admin/news/delete", json=_ids(live, old), headers=admin_headers).json()
    assert res == {"count": 1, "ignored": 1}                      # l'article du fil est protégé
    assert db.scalar(select(func.count()).select_from(News)) == 1
    # La mémoire garde l'empreinte : le collecteur le considérera comme « déjà vu » et ne le recollectera pas.
    assert db.scalar(select(func.count()).select_from(SeenUrl)) == 1
    remembered = db.scalar(select(SeenUrl.url_hash))
    assert remembered in ingest.existing_hashes(db, [remembered])


def test_delete_without_memory_forgets_the_url(client, db, make_news, admin_headers):
    old = make_news("Ancien")
    client.post("/api/admin/news/archive", json=_ids(old), headers=admin_headers)
    client.post("/api/admin/news/delete", json={**_ids(old), "keep_memory": False}, headers=admin_headers)
    assert db.scalar(select(func.count()).select_from(SeenUrl)) == 0


def test_empty_archive_only_touches_archived(client, db, make_news, admin_headers):
    keep, gone = make_news("Reste"), make_news("Part")
    client.post("/api/admin/news/archive", json=_ids(gone), headers=admin_headers)
    assert client.delete("/api/admin/news/archive", headers=admin_headers).json() == {"count": 1}
    assert [n.title for n in db.scalars(select(News))] == ["Reste"]


def test_archive_older_than_n_days(client, db, make_news, admin_headers):
    from datetime import datetime, timedelta, timezone
    now = datetime.now(timezone.utc)
    make_news("Vieux", now - timedelta(days=40))
    make_news("Récent", now - timedelta(days=1))
    assert client.post("/api/admin/news/archive-older", json={"days": 30}, headers=admin_headers).json() == {"count": 1}
    assert [r["title"] for r in client.get("/api/admin/news?scope=active", headers=admin_headers).json()["items"]] == ["Récent"]


def test_purge_requires_confirmation_then_starts_from_scratch(client, db, make_news, admin_headers):
    make_news("Un"), make_news("Deux")
    src = db.scalar(select(Source))
    src.etag = "abc"
    db.commit()
    assert client.post("/api/admin/news/purge", json={"confirm": "oui"}, headers=admin_headers).status_code == 400
    assert db.scalar(select(func.count()).select_from(News)) == 2

    res = client.post("/api/admin/news/purge", json={"confirm": "SUPPRIMER"}, headers=admin_headers).json()
    assert res == {"deleted": 2, "kept_memory": True}
    assert db.scalar(select(func.count()).select_from(News)) == 0
    assert db.scalar(select(func.count()).select_from(SeenUrl)) == 2          # rien ne sera recollecté
    db.refresh(src)
    assert src.etag is None                                                    # le flux sera relu en entier (pas de HTTP 304)
    assert db.scalar(select(func.count()).select_from(Source)) >= 1           # les sources restent


def test_news_management_is_admin_only(client, user_headers):
    assert client.get("/api/admin/news", headers=user_headers).status_code == 403
    assert client.post("/api/admin/news/purge", json={"confirm": "SUPPRIMER"}, headers=user_headers).status_code == 403
