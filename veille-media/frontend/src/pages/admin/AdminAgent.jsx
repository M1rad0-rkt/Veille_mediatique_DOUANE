import { useEffect, useState } from "react";
import { Play, Sparkles } from "lucide-react";
import { ErrorBox, Loading, PageTitle, StatusBadge } from "../../components/ui";
import useAsync from "../../hooks/useAsync";
import { errorMessage } from "../../services/api";
import { admin, agent, categories as categoriesApi } from "../../services/endpoints";
import { formatDateTime, timeAgo } from "../../utils/format";

const windowLabel = (w) => ({
  off: "Sans limite (les derniers articles de chaque flux)",
  today: "Aujourd'hui seulement (depuis minuit)",
  hours: `Les ${w.hours} dernières heures`,
  since_yesterday: `Depuis hier à ${String(w.hour).padStart(2, "0")} h (heure de Madagascar)`,
}[w.mode] || "Sans limite");

export default function AdminAgent() {
  const status = useAsync(() => agent.status(), []);
  const logs = useAsync(() => agent.logs({ page_size: 30 }), []);
  const settings = useAsync(() => admin.settings(), []);
  const [interval, setInterval_] = useState("");
  const [applyAll, setApplyAll] = useState(false);
  const [msg, setMsg] = useState("");

  // Rafraîchissement automatique toutes les 10 s : l'état de l'agent se suit en direct.
  useEffect(() => {
    const id = window.setInterval(() => { status.reload(); logs.reload(); }, 10_000);
    return () => window.clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (settings.data) setInterval_(String(settings.data.default_interval_minutes)); }, [settings.data]);

  // Périmètre de collecte : fenêtre de dates et thèmes suivis
  const cats = useAsync(() => categoriesApi.list(), []);
  const [win, setWin] = useState({ mode: "off", hours: 24, hour: 12 });
  const [followed, setFollowed] = useState([]);
  const [savingScope, setSavingScope] = useState(false);
  const [editingScope, setEditingScope] = useState(false);
  useEffect(() => {
    if (settings.data) { setWin(settings.data.collect_window); setFollowed(settings.data.followed_category_slugs); }
  }, [settings.data]);
  const cancelScope = () => {
    if (settings.data) { setWin(settings.data.collect_window); setFollowed(settings.data.followed_category_slugs); }
    setEditingScope(false);
  };
  const toggleFollowed = (slug) => setFollowed((f) => (f.includes(slug) ? f.filter((x) => x !== slug) : [...f, slug]));
  const saveScope = async () => {
    setSavingScope(true);
    try {
      await admin.saveSettings({ collect_window: { ...win, hours: Number(win.hours), hour: Number(win.hour) }, followed_category_slugs: followed });
      setMsg("Périmètre enregistré. Il s'applique à la prochaine collecte.");
      setEditingScope(false);
      settings.reload(); status.reload();
    } catch (e) { setMsg(errorMessage(e)); } finally { setSavingScope(false); }
  };

  if ((status.loading && !status.data) || (logs.loading && !logs.data)) return <Loading />;
  if (status.error) return <ErrorBox message={status.error} onRetry={status.reload} />;
  const s = status.data;
  const run = async (fn, ok) => { try { await fn(); setMsg(ok); status.reload(); } catch (e) { setMsg(errorMessage(e)); } };
  const saveInterval = async () => {
    try { await admin.saveSettings({ default_interval_minutes: Number(interval), apply_to_all_sources: applyAll }); setMsg("Fréquence enregistrée"); status.reload(); }
    catch (e) { setMsg(errorMessage(e)); }
  };

  return (
    <>
      <PageTitle title="Agent de collecte" subtitle="État du worker, des sources et du traitement IA"
        actions={<>
          <button className="btn-primary" onClick={() => run(() => agent.collect(null), "Collecte demandée pour toutes les sources actives")}><Play className="h-4 w-4" /> Collecter maintenant</button>
          <button className="btn-outline" disabled={!s.ai.configured} onClick={() => run(() => agent.process(), "Traitement IA demandé")}><Sparkles className="h-4 w-4" /> Lancer le traitement IA</button>
        </>} />
      {msg && <p role="status" className="mb-3 text-sm text-slate-600 dark:text-slate-300">{msg}</p>}

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><p className="text-xs text-slate-500">Worker</p>
          <p className={`mt-1 font-semibold ${s.worker_alive ? "text-emerald-600" : "text-red-600"}`}>{s.worker_alive ? "En marche" : "Arrêté ou injoignable"}</p>
          <p className="text-xs text-slate-400">Dernier signal : {timeAgo(s.worker_last_seen)}</p></div>
        <div className="card p-4"><p className="text-xs text-slate-500">Intelligence artificielle</p>
          <p className={`mt-1 font-semibold ${s.ai.configured ? "" : "text-amber-600"}`}>{s.ai.configured ? `${s.ai.provider} · ${s.ai.model}` : "Non configurée"}</p>
          <p className="text-xs text-slate-400">{s.ai.configured ? `${s.pending_ai} article(s) en attente` : "Renseignez GEMINI_API_KEY dans .env puis redémarrez"}</p></div>
        <div className="card p-4"><p className="text-xs text-slate-500">Fréquence de collecte par défaut</p>
          <div className="mt-1 flex items-center gap-2">
            <input className="input !w-20 !py-1" type="number" min={5} max={1440} value={interval} onChange={(e) => setInterval_(e.target.value)} /><span className="text-sm">min</span>
            <button className="btn-outline !py-1" onClick={saveInterval}>OK</button></div>
          <label className="mt-1 flex items-center gap-1 text-xs text-slate-500"><input type="checkbox" checked={applyAll} onChange={(e) => setApplyAll(e.target.checked)} /> Appliquer à toutes les sources</label></div>
      </div>

      <section className="card mb-6 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-semibold text-brand-900 dark:text-white">Périmètre de collecte</h2>
            <p className="mt-1 text-sm text-slate-500">Seuls la période et les thèmes ci-dessous apparaissent dans le fil. Le reste est mis de côté, sans résumé.</p>
          </div>
          {!editingScope && <button className="btn-outline" onClick={() => setEditingScope(true)}>Modifier le périmètre</button>}
        </div>
        {!editingScope ? (
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            <div className="panel px-4 py-3"><dt className="text-xs font-medium text-slate-500">Période collectée</dt><dd className="mt-1 font-medium">{windowLabel(win)}</dd></div>
            <div className="panel px-4 py-3"><dt className="text-xs font-medium text-slate-500">Thèmes suivis</dt>
              <dd className="mt-1 font-medium">{followed.length === 0 ? "Tous les thèmes" : (cats.data || []).filter((c) => followed.includes(c.slug)).map((c) => c.name).join(", ")}</dd></div>
          </dl>
        ) : (<>
        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            <label className="block"><span className="label">Période collectée</span>
              <select className="input" value={win.mode} onChange={(e) => setWin({ ...win, mode: e.target.value })}>
                <option value="off">Sans limite (les derniers articles de chaque flux)</option>
                <option value="today">Aujourd'hui seulement (depuis minuit)</option>
                <option value="hours">Les dernières heures</option>
                <option value="since_yesterday">Depuis hier à une heure précise</option>
              </select>
            </label>
            {win.mode === "hours" && (
              <label className="block"><span className="label">Nombre d'heures (1 à 168)</span>
                <input className="input !w-28" type="number" min={1} max={168} value={win.hours} onChange={(e) => setWin({ ...win, hours: e.target.value })} /></label>
            )}
            {win.mode === "since_yesterday" && (
              <label className="block"><span className="label">Heure de départ, à Madagascar</span>
                <select className="input !w-32" value={win.hour} onChange={(e) => setWin({ ...win, hour: Number(e.target.value) })}>
                  {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")} h</option>)}
                </select></label>
            )}
            <p className="text-xs text-slate-500">Un article dont la date est inconnue n'est jamais écarté : nous ne devinons pas.</p>
          </div>
          <div>
            <span className="label">Thèmes suivis {followed.length === 0 && "(aucun coché : tous les thèmes)"}</span>
            <div className="grid max-h-56 gap-1 overflow-y-auto rounded-lg border border-slate-200 p-2 sm:grid-cols-2 dark:border-slate-800">
              {(cats.data || []).map((c) => (
                <label key={c.id} className="flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-slate-50 dark:hover:bg-slate-800">
                  <input type="checkbox" checked={followed.includes(c.slug)} onChange={() => toggleFollowed(c.slug)} />
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c.color }} />{c.name}
                </label>
              ))}
            </div>
            {followed.length > 0 && <p className="mt-2 text-xs text-slate-500">Chaque article est d'abord classé par l'IA (une requête pour vingt articles) ; il n'apparaît et n'est résumé que s'il correspond à un thème coché. {!s.ai.configured && <b className="text-amber-600">L'IA n'est pas configurée : aucun article n'apparaîtra.</b>}</p>}
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-ghost" onClick={cancelScope} disabled={savingScope}>Annuler</button>
          <button className="btn-primary" onClick={saveScope} disabled={savingScope}>Enregistrer le périmètre</button>
        </div>
        </>)}
      </section>

      <h2 className="mb-2 font-serif text-lg font-semibold text-brand-900 dark:text-white">Sources</h2>
      <div className="card mb-6 overflow-x-auto"><table className="w-full">
        <thead><tr className="border-b border-slate-200 dark:border-slate-800"><th className="th">Source</th><th className="th">État</th><th className="th">Dernière collecte réussie</th><th className="th">Échecs</th></tr></thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {s.sources.map((x) => (
            <tr key={x.id}><td className="td font-medium">{x.name}</td><td className="td"><StatusBadge status={x.status} active={x.is_active} /></td>
              <td className="td text-xs">{x.last_success_at ? `${timeAgo(x.last_success_at)} (${formatDateTime(x.last_success_at)})` : "jamais"}</td>
              <td className="td text-xs">{x.consecutive_failures || "—"}{x.last_error && <p className="max-w-md text-red-600">{x.last_error}</p>}</td></tr>
          ))}
        </tbody></table></div>

      <h2 className="mb-2 font-serif text-lg font-semibold text-brand-900 dark:text-white">Journal de collecte</h2>
      <div className="card overflow-x-auto"><table className="w-full">
        <thead><tr className="border-b border-slate-200 dark:border-slate-800"><th className="th">Début</th><th className="th">Source</th><th className="th">Résultat</th><th className="th">Trouvés</th><th className="th">Nouveaux</th><th className="th">Doublons</th><th className="th">Erreurs</th></tr></thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {(logs.data || []).length === 0 && <tr><td className="td text-slate-500" colSpan={7}>Aucune collecte pour l'instant.</td></tr>}
          {(logs.data || []).map((l) => (
            <tr key={l.id}><td className="td text-xs">{formatDateTime(l.started_at)}</td><td className="td">{l.source_name}</td>
              <td className="td"><StatusBadge status={l.status} />{l.message && <p className="mt-1 max-w-xs text-xs text-slate-500">{l.message}</p>}</td>
              <td className="td">{l.found}</td><td className="td">{l.new}</td><td className="td">{l.duplicates}</td><td className="td">{l.errors}</td></tr>
          ))}
        </tbody></table></div>
    </>
  );
}
