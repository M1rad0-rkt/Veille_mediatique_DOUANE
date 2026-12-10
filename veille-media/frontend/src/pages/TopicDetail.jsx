import { useState } from "react";
import { ArrowLeft, ExternalLink, RefreshCw, Scissors } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import CategoryBadge from "../components/CategoryBadge";
import { TopicSummary } from "../components/TopicCard";
import { ErrorBox, Loading, Spinner } from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import useAsync from "../hooks/useAsync";
import { errorMessage } from "../services/api";
import { topics as api } from "../services/endpoints";
import { formatDateTime } from "../utils/format";

export default function TopicDetail() {
  const { id } = useParams();
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const { data: t, loading, error, reload, setData } = useAsync(() => api.detail(id), [id]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  if (loading && !t) return <Loading />;
  if (error) return <ErrorBox message={error} onRetry={() => navigate("/sujets")} />;

  const run = async (fn, ok) => { setBusy(true); setNotice(""); try { await fn(); setNotice(ok || ""); } catch (e) { setNotice(errorMessage(e)); } finally { setBusy(false); } };
  const regenerate = () => run(async () => setData(await api.regenerate(t.id)), "Résumé régénéré");
  const detach = (a) => window.confirm(`Retirer « ${a.title} » de ce sujet ? Il ne sera plus regroupé automatiquement.`) &&
    run(async () => { const r = await api.detach(t.id, a.id); if (r) setData(r); else navigate("/sujets"); }, "Article retiré du sujet");
  const dissolve = () => window.confirm("Dissoudre ce sujet ? Ses articles redeviennent indépendants.") &&
    run(async () => { await api.dissolve(t.id); navigate("/sujets"); });

  return (
    <div className="mx-auto max-w-3xl">
      <button className="btn-ghost mb-3 !px-2" onClick={() => navigate(-1)}><ArrowLeft className="h-4 w-4" /> Retour</button>
      <article className="card space-y-6 p-5 sm:p-8">
        <header className="space-y-2">
          <div className="flex flex-wrap gap-1.5">{t.categories.map((c) => <CategoryBadge key={c.id} category={c} />)}</div>
          <h1 className="font-serif text-3xl font-semibold leading-tight tracking-tight text-brand-950 dark:text-white">{t.title}</h1>
          <p className="text-sm text-slate-500">{t.article_count} articles, {t.sources.length} média(s) : {t.sources.map((s) => s.name).join(", ")}</p>
        </header>

        <TopicSummary topic={t} />

        {t.key_points?.length > 0 && (
          <section><h2 className="mb-2 font-serif text-lg font-semibold text-brand-900 dark:text-white">Informations essentielles</h2>
            <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed marker:text-brand-500">{t.key_points.map((k, i) => <li key={i}>{k}</li>)}</ul></section>
        )}
        {t.differences && (
          <section className="panel px-4 py-3"><h2 className="mb-1 font-serif text-base font-semibold text-brand-900 dark:text-white">Ce qui diffère selon les médias</h2>
            <p className="text-sm leading-relaxed">{t.differences}</p></section>
        )}

        <section>
          <h2 className="mb-2 font-serif text-lg font-semibold text-brand-900 dark:text-white">Les articles de ce sujet</h2>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {t.articles.map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500"><span className="font-semibold text-brand-700 dark:text-brand-300">{a.source.name}</span>, {a.published_at ? formatDateTime(a.published_at) : "date non disponible"}</p>
                  <Link to={`/actualites/${a.id}`} className="font-serif text-base font-medium hover:text-brand-700">{a.title}</Link>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <a className="btn-soft" href={a.url} target="_blank" rel="noopener noreferrer">Original <ExternalLink className="h-3.5 w-3.5" /></a>
                  {isAdmin && <button className="btn-ghost !p-2" title="Retirer du sujet" onClick={() => detach(a)} disabled={busy}><Scissors className="h-4 w-4" /></button>}
                </div>
              </li>
            ))}
          </ul>
        </section>

        {isAdmin && (
          <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button className="btn-outline" onClick={regenerate} disabled={busy}>{busy ? <Spinner /> : <RefreshCw className="h-4 w-4" />} Régénérer le résumé</button>
            <button className="btn-danger" onClick={dissolve} disabled={busy}>Dissoudre le sujet</button>
          </div>
        )}
        {notice && <p role="status" className="text-sm text-slate-600 dark:text-slate-300">{notice}</p>}
      </article>
    </div>
  );
}
