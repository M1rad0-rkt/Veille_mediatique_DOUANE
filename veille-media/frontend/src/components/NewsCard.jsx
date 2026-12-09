import { useState } from "react";
import { ExternalLink, Star } from "lucide-react";
import { Link } from "react-router-dom";
import { news as newsApi } from "../services/endpoints";
import { publishedLabel } from "../utils/format";
import CategoryBadge from "./CategoryBadge";
import SummaryBlock from "./SummaryBlock";

export default function NewsCard({ item, onChange }) {
  const [fav, setFav] = useState(item.is_favorite);
  const [imgOk, setImgOk] = useState(true);

  const toggleFav = async () => {
    const next = !fav;
    setFav(next);                                   // mise à jour immédiate, annulée si l'API échoue
    try { await newsApi.favorite(item.id, next); onChange?.({ ...item, is_favorite: next }); }
    catch { setFav(!next); }
  };
  const openOriginal = () => { if (!item.is_read) newsApi.read(item.id, true).then(() => onChange?.({ ...item, is_read: true })).catch(() => {}); };

  return (
    // Le filet bleu à gauche signale un article non lu : c'est une information, pas une décoration.
    <article className={`card relative flex flex-col-reverse gap-4 p-4 transition-shadow hover:shadow-lift sm:flex-row sm:p-5 ${item.is_read ? "" : "border-l-[3px] border-l-brand-500"}`}>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
          <span className="font-semibold text-brand-700 dark:text-brand-300">{item.source.name}</span>
          <span className={item.published_at ? "" : "italic"}>{publishedLabel(item)}</span>
          {!item.is_read && <span className="rounded-full bg-brand-50 px-2 py-0.5 font-medium text-brand-700 dark:bg-brand-900/50 dark:text-brand-200">Non lu</span>}
        </p>
        <Link to={`/actualites/${item.id}`} className={`font-serif text-xl leading-snug text-slate-900 hover:text-brand-700 dark:text-slate-50 dark:hover:text-brand-300 ${item.is_read ? "font-medium" : "font-semibold"}`}>
          {item.title}
        </Link>
        <SummaryBlock news={item} compact />
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap gap-1.5">{item.categories.map((c) => <CategoryBadge key={c.id} category={c} />)}</div>
          <div className="flex items-center gap-1">
            <button className="btn-ghost !px-2" onClick={toggleFav} aria-pressed={fav} title={fav ? "Retirer des favoris" : "Ajouter aux favoris"}>
              <Star className={`h-4 w-4 ${fav ? "fill-brand-500 text-brand-500" : ""}`} />
            </button>
            <a className="btn-soft" href={item.url} target="_blank" rel="noopener noreferrer" onClick={openOriginal}>
              Lire l'original <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>
      {item.image_url && imgOk && (
        <img src={item.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImgOk(false)}
             className="h-44 w-full shrink-0 rounded-lg object-cover sm:h-32 sm:w-44" />
      )}
    </article>
  );
}
