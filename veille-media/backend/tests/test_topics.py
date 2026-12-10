"""Regroupement par sujet : similarité, création des sujets, résumé unique, corrections manuelles."""
import json
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.ai.base import RateLimited
from app.models import News, Topic
from app.services import topics as svc

NOW = lambda: datetime.now(timezone.utc) - timedelta(hours=1)   # noqa: E731
LONG = "Les autorités envisagent une suspension temporaire des droits de douane sur le riz importé pour la période de soudure. " * 5


def test_similarity_groups_the_same_event_and_not_others():
    a = svc.signature("Suspension des droits de douane sur le riz",
                      "Les autorités malgaches envisagent une suspension temporaire des droits de douane sur le riz importé.")
    b = svc.signature("À l'approche de la soudure, les autorités envisagent une suspension temporaire des droits de douane sur le riz importé", None)
    litchi = svc.signature("Le prix du kilo de litchi atteint 3 000 ariary", "aux stations de conditionnement")
    plf = svc.signature("Projet de loi de finances 2027 : un budget de relance", "croissance projetée à 5,1 %")
    assert svc.same_subject(a, b)
    assert not svc.same_subject(a, litchi)
    assert not svc.same_subject(a, plf)


class TopicProvider:
    name, model = "fake", "fake-1"

    def __init__(self, excluded=None, error=None):
        self.excluded, self.error, self.calls = excluded or [], error, 0

    def generate_json(self, system, prompt):
        self.calls += 1
        if self.error:
            raise self.error
        return json.dumps({"title": "Suspension des droits de douane sur le riz", "summary": "Résumé unique du sujet.",
                           "key_points": ["Mesure temporaire"], "differences": None, "excluded": self.excluded})


@pytest.fixture()
def three(make_news):
    a = make_news("Suspension des droits de douane sur le riz importé", NOW(), content_text=LONG,
                  excerpt="Les autorités malgaches envisagent une suspension temporaire des droits de douane sur le riz importé.")
    b = make_news("Droits de douane : suspension temporaire sur le riz importé pendant la soudure", NOW(), content_text=LONG,
                  excerpt="Une suspension temporaire des droits de douane sur le riz importé est envisagée.")
    c = make_news("Match de football à Mahamasina", NOW(), excerpt="Victoire des Barea.")
    return a, b, c


def test_group_recent_creates_one_topic_for_similar_articles(db, three):
    a, b, c = three
    assert svc.group_recent(db) == 1
    db.expire_all()
    assert a.topic_id == b.topic_id is not None
    assert c.topic_id is None                                    # le troisième article est un autre sujet
    topic = db.get(Topic, a.topic_id)
    assert topic.status == "pending"
    assert svc.group_recent(db) == 0                             # rien ne change : pas de nouveau résumé à produire


def test_topic_gets_one_summary_for_all_articles(db, three):
    a, _, _ = three
    svc.group_recent(db)
    provider = TopicProvider()
    assert svc.process_topics(db, provider=provider, sleep=lambda s: None) == 1
    topic = db.get(Topic, a.topic_id)
    assert (topic.status, topic.summary, provider.calls) == ("ok", "Résumé unique du sujet.", 1)   # un appel pour deux articles
    assert topic.title == "Suspension des droits de douane sur le riz"


def test_ai_can_reject_an_article_that_does_not_belong(db, three):
    a, b, _ = three
    svc.group_recent(db)
    svc.process_topics(db, provider=TopicProvider(excluded=[2]), sleep=lambda s: None)
    db.expire_all()
    assert db.scalar(select(Topic.id)) is None                   # il ne reste qu'un article : le sujet disparaît
    assert a.topic_id is None and b.topic_id is None


def test_rate_limit_leaves_topic_pending(db, three):
    a, _, _ = three
    svc.group_recent(db)
    svc.process_topics(db, provider=TopicProvider(error=RateLimited("429")), sleep=lambda s: None)
    assert db.get(Topic, a.topic_id).status == "pending"


def test_new_article_joining_a_topic_resets_its_summary(db, three, make_news):
    a, _, _ = three
    svc.group_recent(db)
    svc.process_topics(db, provider=TopicProvider(), sleep=lambda s: None)
    make_news("Riz importé : la suspension temporaire des droits de douane confirmée", NOW(), content_text=LONG,
              excerpt="La suspension temporaire des droits de douane sur le riz importé est confirmée.")
    svc.group_recent(db)
    db.expire_all()
    topic = db.get(Topic, a.topic_id)
    assert topic.status == "pending"                             # un article de plus : le résumé est à refaire
    assert db.query(News).filter(News.topic_id == topic.id).count() == 3


# ---------- API ----------
def test_topics_api_list_detail_and_manual_detach(client, db, three, admin_headers, user_headers):
    a, b, _ = three
    svc.group_recent(db)
    svc.process_topics(db, provider=TopicProvider(), sleep=lambda s: None)

    page = client.get("/api/topics", headers=user_headers).json()
    assert page["total"] == 1 and page["items"][0]["article_count"] == 2
    topic_id = page["items"][0]["id"]
    detail = client.get(f"/api/topics/{topic_id}", headers=user_headers).json()
    assert detail["summary"] == "Résumé unique du sujet." and len(detail["articles"]) == 2
    assert client.get("/api/topics?q=football", headers=user_headers).json()["total"] == 0

    assert client.post(f"/api/topics/{topic_id}/detach", json={"news_id": a.id}, headers=user_headers).status_code == 403
    assert client.post(f"/api/topics/{topic_id}/detach", json={"news_id": a.id}, headers=admin_headers).status_code == 200
    assert client.get(f"/api/topics/{topic_id}", headers=user_headers).status_code == 404   # il ne restait qu'un article
    db.expire_all()
    assert a.no_group is True                                    # détaché à la main : plus jamais regroupé automatiquement
    svc.group_recent(db)
    assert db.get(News, a.id).topic_id is None
