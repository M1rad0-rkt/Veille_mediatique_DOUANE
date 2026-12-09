"""Périmètre de collecte : fenêtre de dates et catégories suivies."""
import json
import re
from datetime import datetime, timezone

import pytest
from sqlalchemy import func, select

from app.agents.collector import collect_source
from app.models import AppSetting, News, Source
from app.models.news import VISIBLE
from app.services import scope
from app.services.enrichment import process_pending
from tests.test_collector import _server


@pytest.fixture()
def source(db):
    s = Source(name="Journal test", base_url="https://journal.test/", type="rss", feed_url="https://journal.test/feed.xml")
    db.add(s)
    db.commit()
    return s


@pytest.fixture()
def clean_scope(db):
    """Les réglages vivent dans app_settings (non vidée entre les tests) : on les remet à zéro."""
    yield
    for key in (scope.WINDOW_KEY, scope.FOLLOWED_KEY):
        row = db.get(AppSetting, key)
        if row:
            db.delete(row)
    db.commit()


# ---------- fenêtre de dates (sans base) ----------
NOW = datetime(2026, 12, 10, 10, 0, tzinfo=timezone.utc)     # 13 h à Madagascar (UTC+3)


def test_window_cutoffs_use_madagascar_time():
    assert scope.window_cutoff({"mode": "off"}, NOW) is None
    assert scope.window_cutoff({"mode": "today"}, NOW) == datetime(2026, 12, 9, 21, 0, tzinfo=timezone.utc)
    assert scope.window_cutoff({"mode": "hours", "hours": 24}, NOW) == datetime(2026, 12, 9, 10, 0, tzinfo=timezone.utc)
    assert scope.window_cutoff({"mode": "since_yesterday", "hour": 12}, NOW) == datetime(2026, 12, 9, 9, 0, tzinfo=timezone.utc)


def test_undated_articles_are_never_dropped_by_the_window():
    cut = scope.window_cutoff({"mode": "today"}, NOW)
    assert scope.outside_window(None, cut) is False
    assert scope.outside_window(datetime(2026, 12, 1, tzinfo=timezone.utc), cut) is True
    assert scope.outside_window(datetime(2026, 12, 10, 8, 0, tzinfo=timezone.utc), cut) is False


# ---------- collecte avec fenêtre ----------
def test_collect_skips_old_articles_and_does_not_refetch_them(db, source, clean_scope):
    scope.set_window(db, {"mode": "hours", "hours": 1, "hour": 12})
    db.commit()
    with _server() as client:
        first = collect_source(db, source.id, client)
        second = collect_source(db, source.id, client)
    status = {n.title: n.processing_status for n in db.scalars(select(News))}
    assert status["Le budget de l'État augmente"] == "out_of_scope"           # daté du 23/11 : trop ancien
    assert status["Match de football à Mahamasina"] in ("extracted", "collected")  # sans date : jamais écarté
    assert "plus anciens" in (first.message or "")
    assert db.scalar(select(func.count()).select_from(News).where(VISIBLE)) == 2
    assert (second.new, second.duplicates) == (0, 3)                          # mémorisés : pas de nouveau téléchargement


# ---------- catégories suivies ----------
class ScriptedProvider:
    """Répond au tri (une requête pour tous les titres) puis au résumé, selon les mots du titre."""
    name, model = "fake", "fake-1"

    def __init__(self):
        self.triage_calls = self.summary_calls = 0

    @staticmethod
    def _slug(title: str) -> str:
        t = title.lower()
        return "economie-finances" if "budget" in t else "sport" if "football" in t else "autres"

    def generate_json(self, system, prompt):
        if "--- ARTICLES ---" in prompt:
            self.triage_calls += 1
            items = re.findall(r"^\[(\d+)\] (.+)$", prompt, flags=re.M)
            return json.dumps({"results": [{"n": int(n), "categories": [{"slug": self._slug(t), "confidence": 0.9}]} for n, t in items]})
        self.summary_calls += 1
        title = re.search(r"^Titre : (.+)$", prompt, flags=re.M).group(1)
        return json.dumps({"categories": [{"slug": self._slug(title), "confidence": 0.9}], "summary": "Résumé de test.",
                           "key_points": [], "entities": {"people": [], "organizations": [], "places": []}})


def test_followed_categories_triage_then_summarise_only_what_matters(db, source, clean_scope):
    scope.set_followed(db, ["economie-finances", "inconnue"])
    assert scope.followed_slugs(db) == ["economie-finances"]                  # identifiant inconnu écarté
    with _server() as client:
        collect_source(db, source.id, client)
    assert db.scalar(select(func.count()).select_from(News).where(News.processing_status == "pending_triage")) == 3
    assert db.scalar(select(func.count()).select_from(News).where(VISIBLE)) == 0   # rien n'est affiché avant le tri

    provider = ScriptedProvider()
    process_pending(db, provider=provider, sleep=lambda s: None)
    status = {n.title: n.processing_status for n in db.scalars(select(News))}
    assert status["Le budget de l'État augmente"] == "enriched"
    assert status["Match de football à Mahamasina"] == "out_of_scope"
    assert status["Article daté du futur"] == "out_of_scope"
    assert provider.triage_calls == 1                                         # trois titres, une seule requête
    assert provider.summary_calls == 1                                        # un seul résumé : seul l'article suivi

    # Si l'on suit aussi le sport, l'article écarté revient dans le fil et attend son résumé
    scope.set_followed(db, ["economie-finances", "sport"])
    foot = db.scalar(select(News).where(News.title == "Match de football à Mahamasina"))
    assert foot.processing_status in ("extracted", "collected")
    # Et « toutes les catégories » fait revenir tout ce qui avait été écarté pour sa catégorie
    scope.set_followed(db, [])
    assert db.scalar(select(func.count()).select_from(News).where(News.processing_status == "out_of_scope")) == 0


# ---------- API ----------
def test_settings_api_roundtrip_and_permissions(client, admin_headers, user_headers, clean_scope):
    r = client.get("/api/admin/settings", headers=admin_headers).json()
    assert r["collect_window"]["mode"] == "off" and r["followed_category_slugs"] == []
    assert client.get("/api/admin/settings", headers=user_headers).status_code == 403

    body = {"collect_window": {"mode": "since_yesterday", "hour": 12}, "followed_category_slugs": ["economie-finances", "zzz"]}
    out = client.put("/api/admin/settings", json=body, headers=admin_headers).json()
    assert out["collect_window"] == {"mode": "since_yesterday", "hours": 24, "hour": 12}
    assert out["followed_category_slugs"] == ["economie-finances"]

    bad = client.put("/api/admin/settings", json={"collect_window": {"mode": "hier"}}, headers=admin_headers)
    assert bad.status_code == 422
    # un champ absent ne modifie rien
    assert client.put("/api/admin/settings", json={}, headers=admin_headers).json()["followed_category_slugs"] == ["economie-finances"]
