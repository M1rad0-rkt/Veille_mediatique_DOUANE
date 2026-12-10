"""Regroupement par sujet : plusieurs articles qui racontent le même événement partagent un résumé unique.

1) Regroupement lexical (sans appel IA) : mots du titre et du début du texte, sans accents ni mots vides.
2) Le résumé du sujet est écrit par l'IA, qui peut aussi signaler un article « hors sujet » : il est alors détaché.
Les seuils sont volontairement prudents : mieux vaut rater un regroupement que fusionner deux affaires différentes."""
import json
import logging
import re
import time
import unicodedata
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.orm import Session, joinedload

from app.ai import get_provider
from app.ai.base import AIProvider, ProviderError, RateLimited
from app.ai.prompts import TOPIC_PROMPT_VERSION, TOPIC_SYSTEM, build_topic_prompt
from app.core.config import settings
from app.models import News, Topic
from app.models.news import VISIBLE

log = logging.getLogger(__name__)

WINDOW_HOURS = 72          # on ne rapproche que des articles récents
MAX_CANDIDATES = 400
THRESHOLD = 0.45           # part de mots communs (pondérée) pour considérer deux articles comme un même sujet
MIN_SHARED_TITLE = 2       # mots du titre en commun
MIN_SHARED_ALL = 3
RETRY_AFTER = timedelta(minutes=15)

STOP = set("""les des une aux par pour dans sur avec sans sous entre vers chez dont mais donc ainsi alors aussi plus moins tres
tout tous toute toutes cette cet ces son sa ses leur leurs notre nos votre vos qui que quoi quel quelle quels quelles
est sont ete etre avoir ont fait faire font peut peuvent doit doivent selon apres avant depuis lors pendant encore deja
the and for new madagascar malgache malgaches madagasikara hier aujourd demain annee annees jour jours""".split())
_WORD = re.compile(r"[a-z0-9]+")


def fold(text: str) -> str:
    text = unicodedata.normalize("NFKD", (text or "").lower())
    return "".join(c for c in text if not unicodedata.combining(c))


def _words(text: str) -> set[str]:
    out = set()
    for w in _WORD.findall(fold(text)):
        if w in STOP or len(w) < 3:
            continue
        out.add(w[:6] if len(w) > 6 and not w.isdigit() else w)   # racine grossière : suspension / suspendue
    return out


@dataclass
class Signature:
    title: set[str]
    weights: dict[str, int]


def signature(title: str, excerpt: str | None) -> Signature:
    t = _words(title)
    weights = {w: 2 for w in t}                                  # un mot du titre compte double
    for w in _words((excerpt or "")[:300]):
        weights[w] = weights.get(w, 0) + 1
    return Signature(t, weights)


def similarity(a: Signature, b: Signature) -> float:
    if len(a.title & b.title) < MIN_SHARED_TITLE:
        return 0.0
    shared = set(a.weights) & set(b.weights)
    if len(shared) < MIN_SHARED_ALL:
        return 0.0
    inter = sum(min(a.weights[k], b.weights[k]) for k in shared)
    denom = min(sum(a.weights.values()), sum(b.weights.values()))
    return inter / denom if denom else 0.0


def same_subject(a: Signature, b: Signature) -> bool:
    return similarity(a, b) >= THRESHOLD


# ---------- regroupement ----------
def group_recent(db: Session, now: datetime | None = None) -> int:
    """Rapproche les articles récents du fil. Retourne le nombre de sujets créés ou modifiés."""
    now = now or datetime.now(timezone.utc)
    rows = db.execute(
        select(News.id, News.title, News.excerpt, News.topic_id).where(
            VISIBLE, News.no_group.is_(False), News.sort_date >= now - timedelta(hours=WINDOW_HOURS))
        .order_by(News.sort_date.desc()).limit(MAX_CANDIDATES)).all()
    sigs = [signature(r.title, r.excerpt) for r in rows]
    parent = list(range(len(rows)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i in range(len(rows)):
        for j in range(i + 1, len(rows)):
            if same_subject(sigs[i], sigs[j]):
                parent[find(i)] = find(j)
    comps: dict[int, list[int]] = {}
    for i in range(len(rows)):
        comps.setdefault(find(i), []).append(i)

    touched = 0
    for members in comps.values():
        if len(members) < 2:
            continue
        ids = [rows[i].id for i in members]
        existing = sorted({rows[i].topic_id for i in members if rows[i].topic_id})
        if existing:
            target = db.get(Topic, existing[0])
            for other in existing[1:]:                            # deux sujets se révèlent n'en faire qu'un : on les fusionne
                db.execute(update(News).where(News.topic_id == other).values(topic_id=target.id))
                db.execute(delete(Topic).where(Topic.id == other))
        else:
            target = Topic(title=rows[members[0]].title)          # titre provisoire : l'IA en propose un meilleur
            db.add(target)
            db.flush()
        changed = bool(len(existing) != 1) or any(rows[i].topic_id != target.id for i in members)
        db.execute(update(News).where(News.id.in_(ids)).values(topic_id=target.id))
        if changed:
            target.status, target.attempts, target.updated_at = "pending", 0, now
            touched += 1
    db.commit()
    return touched


def release_small_topics(db: Session) -> int:
    """Un sujet qui n'a plus au moins deux articles visibles n'a plus lieu d'être."""
    counts = dict(db.execute(select(News.topic_id, func.count()).where(VISIBLE, News.topic_id.isnot(None))
                             .group_by(News.topic_id)).all())
    removed = 0
    for tid in db.scalars(select(Topic.id)):
        if counts.get(tid, 0) < 2:
            db.execute(update(News).where(News.topic_id == tid).values(topic_id=None))
            db.execute(delete(Topic).where(Topic.id == tid))
            removed += 1
    db.commit()
    return removed


def dissolve(db: Session, topic: Topic, block_regroup: bool = False) -> None:
    values = {"topic_id": None, **({"no_group": True} if block_regroup else {})}
    db.execute(update(News).where(News.topic_id == topic.id).values(**values))
    db.execute(delete(Topic).where(Topic.id == topic.id))
    db.commit()


def detach_article(db: Session, topic: Topic, news_id: int) -> bool:
    """Retire un article du sujet, à la main : il ne sera plus jamais regroupé automatiquement."""
    res = db.execute(update(News).where(News.id == news_id, News.topic_id == topic.id).values(topic_id=None, no_group=True))
    if not res.rowcount:
        db.rollback()
        return False
    left = db.scalar(select(func.count()).select_from(News).where(News.topic_id == topic.id, VISIBLE)) or 0
    if left < 2:
        dissolve(db, topic)
    else:
        topic.status, topic.attempts, topic.updated_at = "pending", 0, datetime.now(timezone.utc)
        db.commit()
    return True


# ---------- résumé du sujet ----------
class TopicResult(BaseModel):
    title: str | None = None
    summary: str | None = None
    key_points: list[str] = []
    differences: str | None = None
    excluded: list[int] = Field(default_factory=list)


def parse_topic_result(raw: str) -> TopicResult:
    cleaned = re.sub(r"^```(?:json)?|```$", "", raw.strip(), flags=re.M).strip()
    try:
        r = TopicResult.model_validate(json.loads(cleaned))
    except (ValueError, ValidationError) as e:
        raise ProviderError(f"Réponse IA non conforme : {str(e)[:200]}") from e
    r.key_points = [str(k).strip() for k in r.key_points if str(k).strip()][:5]
    return r


def summarise_topic(db: Session, topic: Topic, provider: AIProvider) -> None:
    members = list(db.scalars(select(News).where(News.topic_id == topic.id, VISIBLE).order_by(News.sort_date)
                              .options(joinedload(News.source))).unique())
    if len(members) < 2:
        dissolve(db, topic)
        return
    budget = settings.ai_max_input_chars // len(members)
    articles = []
    for i, m in enumerate(members, 1):
        text = (m.content_text or m.excerpt or "")[: max(500, min(2500, budget))]
        articles.append((i, m.source.name, m.published_at.date().isoformat() if m.published_at else None, m.title, text))
    if sum(len(a[4]) for a in articles) < settings.ai_min_content_chars:
        topic.status, topic.summary, topic.error = "insufficient_content", None, "Textes trop courts pour un résumé fiable"
        topic.updated_at = datetime.now(timezone.utc)
        db.commit()
        return
    attempts = topic.attempts + 1
    try:
        result = parse_topic_result(provider.generate_json(TOPIC_SYSTEM, build_topic_prompt(articles)))
    except RateLimited:
        raise
    except ProviderError as e:
        topic.status, topic.error, topic.attempts = "failed", str(e)[:500], attempts
        topic.provider, topic.model = provider.name, provider.model
        topic.updated_at = datetime.now(timezone.utc)
        db.commit()
        log.warning("IA : échec sur le sujet %s (tentative %s) : %s", topic.id, attempts, e)
        return

    excluded = {n for n in result.excluded if 1 <= n <= len(members)}
    if excluded:                                              # le modèle signale des articles hors sujet : on les détache
        ids = [members[n - 1].id for n in excluded]
        db.execute(update(News).where(News.id.in_(ids)).values(topic_id=None))
        db.flush()
        if len(members) - len(excluded) < 2:
            dissolve(db, topic)
            return
    if not (result.summary and result.summary.strip()):
        topic.status, topic.error, topic.attempts = "failed", "Le modèle n'a pas fourni de résumé", attempts
        db.commit()
        return
    topic.status, topic.error, topic.attempts = "ok", None, attempts
    topic.summary, topic.key_points, topic.differences = result.summary.strip(), result.key_points, (result.differences or None)
    if result.title and result.title.strip():
        topic.title = result.title.strip()[:300]
    topic.provider, topic.model, topic.prompt_version = provider.name, provider.model, TOPIC_PROMPT_VERSION
    topic.updated_at = datetime.now(timezone.utc)
    db.commit()


def pending_topics(db: Session, limit: int) -> list[Topic]:
    retry_cutoff = datetime.now(timezone.utc) - RETRY_AFTER
    return list(db.scalars(select(Topic).where(or_(
        Topic.status == "pending",
        and_(Topic.status == "failed", Topic.attempts < settings.ai_max_attempts, Topic.updated_at < retry_cutoff)))
        .order_by(Topic.updated_at.desc()).limit(limit)))


def process_topics(db: Session, provider: AIProvider | None = None, limit: int = 5, sleep=time.sleep) -> int:
    provider = provider or get_provider()
    group_recent(db)
    release_small_topics(db)
    if provider is None:
        return 0
    gap = 60.0 / settings.ai_requests_per_minute if settings.ai_requests_per_minute > 0 else 0
    done = 0
    for topic in pending_topics(db, limit):
        try:
            summarise_topic(db, topic, provider)
        except RateLimited:
            log.warning("Quota IA atteint : sujets repris au prochain passage")
            break
        except Exception:
            log.exception("Erreur inattendue sur le sujet %s", topic.id)
            db.rollback()
        done += 1
        if gap:
            sleep(gap)
    return done
