import { ExternalLink, Layers, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { formatDateTime } from "../utils/format";
import CategoryBadge from "./CategoryBadge";

// Résumé d'un sujet : un seul résumé pour tous les articles. Rien n'est inventé si l'IA n'a pas (encore) répondu.
export function TopicSummary({ topic }) {
  if (topic.status === "ok" && topic.summary) {
    return (
      <div className="panel border-l-2 border-brand-500 px-3.5 py-2.5">
        <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-brand-700 dark:text-brand-200">
          <Sparkles className="h-3.5 w-3.5" /> Résumé généré par IA à partir de {topic.article_count} articles
        </p>
        <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">{topic.summary}</p>
      </div>
    );
  }
  const msg = topic.status === "insufficient_content" ? "Résumé non disponible : les textes récupérés sont trop courts pour un résumé fiable."
    : topic.status === "failed" ? "Résumé non disponible : la génération a échoué." : "Résumé en cours de génération…";
  return <p className="text-sm italic text-slate-500">{msg}</p>;
}

export default function TopicCard({ topic }) {
  const shown = topic.articles.slice(0, 4);
  return (
    <article className="card space-y-3 p-4 transition-shadow hover:shadow-lift sm:p-5">
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 font-medium text-brand-700 dark:bg-brand-900/50 dark:text-brand-200">
          <Layers className="h-3 w-3" /> {topic.article_count} articles
        </span>
        <span>{topic.sources.length > 1 ? `${topic.sources.length} médias` : topic.sources[0]?.name}</span>
        <span>{formatDateTime(topic.latest_at)}</span>
      </p>
      <Link to={`/sujets/${topic.id}`} className="block font-serif text-xl font-semibold leading-snug text-slate-900 hover:text-brand-700 dark:text-slate-50 dark:hover:text-brand-300">
        {topic.title}
      </Link>
      <TopicSummary topic={topic} />
      <div>
        <p className="mb-1 text-xs font-medium text-slate-500">Aussi paru dans</p>
        <ul className="space-y-1">
          {shown.map((a) => (
            <li key={a.id} className="flex items-baseline gap-2 text-sm">
              <span className="shrink-0 font-semibold text-brand-700 dark:text-brand-300">{a.source.name}</span>
              <Link to={`/actualites/${a.id}`} className={`min-w-0 truncate hover:text-brand-700 ${a.is_read ? "text-slate-500" : ""}`}>{a.title}</Link>
              <a href={a.url} target="_blank" rel="noopener noreferrer" className="shrink-0 text-slate-400 hover:text-brand-600" aria-label="Lire l'original"><ExternalLink className="h-3.5 w-3.5" /></a>
            </li>
          ))}
        </ul>
        {topic.articles.length > shown.length && (
          <Link to={`/sujets/${topic.id}`} className="mt-1 inline-block text-xs text-brand-700 hover:underline dark:text-brand-300">+ {topic.articles.length - shown.length} autre(s) article(s)</Link>
        )}
      </div>
      {topic.categories.length > 0 && <div className="flex flex-wrap gap-1.5">{topic.categories.map((c) => <CategoryBadge key={c.id} category={c} />)}</div>}
    </article>
  );
}
