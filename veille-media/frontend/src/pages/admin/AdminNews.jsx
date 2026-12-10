import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, ArchiveRestore, Search, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import Pagination from "../../components/Pagination";
import { EmptyState, ErrorBox, Field, Loading, Modal, PageTitle, Spinner } from "../../components/ui";
import useAsync from "../../hooks/useAsync";
import useDebounce from "../../hooks/useDebounce";
import { errorMessage } from "../../services/api";
import { adminNews as api, sources as sourcesApi } from "../../services/endpoints";
import { formatDateTime } from "../../utils/format";

const TABS = [
  ["active", "Actives", "Visibles dans le fil des agents"],
  ["archived", "Archivées", "Sorties du fil, conservées. Vous pouvez les restaurer, les supprimer ou vider l'archive."],
  ["excluded", "Hors périmètre", "Écartées par la fenêtre de dates ou les thèmes suivis, ou en attente de tri par l'IA."],
];
const SUMMARY = { ok: "Résumé", insufficient_content: "Texte court", failed: "Échec" };

function ResetModal({ onClose, onDone }) {
  const [typed, setTyped] = useState("");
  const [keepMemory, setKeepMemory] = useState(true);
  const [clearLogs, setClearLogs] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    setBusy(true); setError("");
    try { onDone(await api.purge({ confirm: typed, keep_memory: keepMemory, clear_logs: clearLogs })); onClose(); }
    catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  return (
    <Modal title="Repartir de zéro" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p>Toutes les actualités (actives, archivées et écartées), leurs résumés, les sujets, les favoris et l'historique de lecture seront <b>supprimés définitivement</b>.
           Les sources, les catégories, les comptes et les réglages restent en place.</p>
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={keepMemory} onChange={(e) => setKeepMemory(e.target.checked)} />
          <span><b>Garder la mémoire des adresses supprimées</b> (recommandé) : ces articles ne seront jamais recollectés, seul le nouveau sera collecté.
            Décochez pour que les articles encore présents dans les flux des médias reviennent.</span></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={clearLogs} onChange={(e) => setClearLogs(e.target.checked)} /> Effacer aussi le journal de collecte</label>
        <Field label="Pour confirmer, tapez SUPPRIMER"><input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus /></Field>
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Annuler</button>
          <button className="btn-danger" disabled={typed.trim() !== "SUPPRIMER" || busy} onClick={go}>{busy && <Spinner />} Tout supprimer</button>
        </div>
      </div>
    </Modal>
  );
}

export default function AdminNews() {
  const [tab, setTab] = useState("active");
  const [q, setQ] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(new Set());
  const [days, setDays] = useState(30);
  const [msg, setMsg] = useState("");
  const [reset, setReset] = useState(false);
  const dq = useDebounce(q, 400);

  const { data: srcs } = useAsync(() => sourcesApi.list(), []);
  const query = useMemo(() => ({ scope: tab, q: dq, source_id: sourceId, page, page_size: 25 }), [tab, dq, sourceId, page]);
  const { data, loading, error, reload } = useAsync(() => api.list(query), [query]);
  useEffect(() => { setPage(1); setSelected(new Set()); }, [tab, dq, sourceId]);

  const ids = [...selected];
  const act = useCallback(async (fn, ok) => {
    try { const r = await fn(); setMsg(typeof ok === "function" ? ok(r) : ok); setSelected(new Set()); reload(); }
    catch (e) { setMsg(errorMessage(e)); }
  }, [reload]);
  const toggle = (id) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleAll = () => setSelected((s) => (s.size === data.items.length ? new Set() : new Set(data.items.map((i) => i.id))));

  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const counts = data.counts;

  return (
    <>
      <PageTitle title="Gestion des actualités" subtitle="Archivez, restaurez ou supprimez les articles collectés"
        actions={<button className="btn-danger" onClick={() => setReset(true)}><Trash2 className="h-4 w-4" /> Repartir de zéro</button>} />

      <div className="mb-4 flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-800" role="tablist">
        {TABS.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
                  className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === key ? "border-brand-600 text-brand-700 dark:text-brand-200" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {label} <span className="ml-1 text-xs text-slate-400">{counts[key]}</span>
          </button>
        ))}
      </div>
      <p className="mb-3 text-sm text-slate-500">{TABS.find((t) => t[0] === tab)[2]}</p>
      {msg && <p role="status" className="mb-3 text-sm text-slate-600 dark:text-slate-300">{msg}</p>}

      <div className="card mb-3 flex flex-wrap items-end gap-3 p-4">
        <label className="relative min-w-[220px] flex-1"><span className="label">Rechercher dans les titres</span>
          <Search className="pointer-events-none absolute left-3 top-[34px] h-4 w-4 text-slate-400" />
          <input className="input pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Mot du titre" /></label>
        <label><span className="label">Source</span>
          <select className="input" value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
            <option value="">Toutes</option>{(srcs || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        {tab === "active" && (
          <div className="flex items-end gap-2">
            <label><span className="label">Archiver ce qui a plus de</span>
              <span className="flex items-center gap-2"><input className="input !w-20" type="number" min={1} value={days} onChange={(e) => setDays(e.target.value)} /> <span className="text-sm">jours</span></span></label>
            <button className="btn-outline" onClick={() => window.confirm(`Archiver tous les articles de plus de ${days} jours ?`) && act(() => api.archiveOlder(Number(days)), (r) => `${r.count} article(s) archivé(s)`)}>Archiver</button>
          </div>
        )}
        {tab === "archived" && counts.archived > 0 && (
          <button className="btn-danger" onClick={() => window.confirm(`Vider l'archive : supprimer définitivement ${counts.archived} article(s) ? Ils ne seront pas recollectés.`) &&
            act(() => api.emptyArchive(true), (r) => `${r.count} article(s) supprimé(s) de l'archive`)}><Trash2 className="h-4 w-4" /> Vider l'archive</button>
        )}
      </div>

      {ids.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-brand-50 px-4 py-2 text-sm dark:bg-brand-900/30">
          <span className="font-medium">{ids.length} sélectionné(s)</span>
          {tab === "active" && <button className="btn-outline !py-1" onClick={() => act(() => api.archive(ids), (r) => `${r.count} article(s) archivé(s)`)}><Archive className="h-4 w-4" /> Archiver</button>}
          {tab === "archived" && <button className="btn-outline !py-1" onClick={() => act(() => api.restore(ids), (r) => `${r.count} article(s) restauré(s)`)}><ArchiveRestore className="h-4 w-4" /> Restaurer</button>}
          {tab !== "active" && <button className="btn-danger !py-1" onClick={() => window.confirm(`Supprimer définitivement ${ids.length} article(s) ? Ils ne seront pas recollectés.`) &&
            act(() => api.remove(ids, true), (r) => `${r.count} article(s) supprimé(s)`)}><Trash2 className="h-4 w-4" /> Supprimer</button>}
          <button className="btn-ghost !py-1" onClick={() => setSelected(new Set())}>Annuler la sélection</button>
        </div>
      )}

      {data.items.length === 0 ? <EmptyState title="Aucun article ici" hint="Changez d'onglet ou de filtre." /> : (
        <div className={`card overflow-x-auto transition-opacity ${loading ? "opacity-60" : ""}`}>
          <table className="w-full">
            <thead><tr className="border-b border-slate-200 dark:border-slate-800">
              <th className="th w-10"><input type="checkbox" aria-label="Tout sélectionner" checked={selected.size === data.items.length} onChange={toggleAll} /></th>
              <th className="th">Article</th><th className="th">Date</th><th className="th">Résumé</th><th className="th">Catégories</th></tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.items.map((n) => (
                <tr key={n.id} className={selected.has(n.id) ? "bg-brand-50/60 dark:bg-brand-900/20" : ""}>
                  <td className="td"><input type="checkbox" aria-label="Sélectionner" checked={selected.has(n.id)} onChange={() => toggle(n.id)} /></td>
                  <td className="td max-w-md">
                    {tab === "active" ? <Link to={`/actualites/${n.id}`} className="font-serif font-medium hover:text-brand-700">{n.title}</Link> : <span className="font-serif font-medium">{n.title}</span>}
                    <p className="text-xs text-slate-500">{n.source_name}{n.topic_id && <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 text-brand-700 dark:bg-brand-900/50 dark:text-brand-200">dans un sujet</span>}</p>
                  </td>
                  <td className="td whitespace-nowrap text-xs">{n.published_at ? formatDateTime(n.published_at) : <i>non disponible</i>}</td>
                  <td className="td text-xs">{n.summary_status ? SUMMARY[n.summary_status] : n.processing_status === "out_of_scope" ? "Écarté" : n.processing_status === "pending_triage" ? "En attente de tri" : "En attente"}</td>
                  <td className="td text-xs">{n.categories.join(", ") || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
      {reset && <ResetModal onClose={() => setReset(false)} onDone={(r) => { setMsg(`${r.deleted} article(s) supprimé(s). La collecte repart de zéro${r.kept_memory ? " : seuls les nouveaux articles seront collectés" : ""}.`); setSelected(new Set()); reload(); }} />}
    </>
  );
}
