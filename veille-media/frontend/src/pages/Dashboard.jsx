import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ErrorBox, Loading, PageTitle } from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { useNewsPoll } from "../contexts/NewsPollContext";
import useAsync from "../hooks/useAsync";
import { dashboard } from "../services/endpoints";
import { formatDateTime, timeAgo } from "../utils/format";

const BRAND = "#1E58C8";
const tooltipStyle = { borderRadius: 10, border: "1px solid #D6E3F5", boxShadow: "0 8px 24px -8px rgb(14 42 102 / .25)", fontSize: 12 };

// Bandeau de chiffres : une seule surface découpée par des filets, plus calme qu'une rangée de cartes identiques.
const StatBand = ({ items, title }) => (
  <section aria-label={title} className="card mt-4 grid grid-cols-2 divide-slate-200 dark:divide-slate-800 sm:grid-cols-4 sm:divide-x">
    {items.map((it) => (
      <div key={it.label} className="px-5 py-4">
        <p className="text-xs text-slate-500">{it.label}</p>
        <p className="mt-1 font-serif text-3xl font-semibold tabular-nums text-brand-900 dark:text-white">{it.value}</p>
      </div>
    ))}
  </section>
);

export default function Dashboard() {
  const { isAdmin } = useAuth();
  const { refreshKey } = useNewsPoll();
  const { data: d, loading, error, reload } = useAsync(() => (isAdmin ? dashboard.admin() : dashboard.me()), [isAdmin, refreshKey]);
  if (loading && !d) return <Loading />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;

  const series = d.daily_series.map((p) => ({ ...p, label: p.day.slice(8, 10) + "/" + p.day.slice(5, 7) }));
  const cats = d.by_category.filter((c) => c.count > 0);
  return (
    <>
      <PageTitle title="Tableau de bord" subtitle="Vue d'ensemble de la veille" />

      {/* Le chiffre qui compte pour une équipe de veille : ce qui est tombé aujourd'hui. */}
      <section className="overflow-hidden rounded-2xl bg-gradient-to-br from-brand-900 via-brand-800 to-brand-600 p-6 text-white shadow-lift sm:p-8">
        <p className="text-sm text-brand-100/90">Aujourd'hui</p>
        <div className="mt-1 flex flex-wrap items-end gap-x-4 gap-y-1">
          <span className="font-serif text-6xl font-semibold leading-none tabular-nums sm:text-7xl">{d.today_news}</span>
          <span className="pb-1.5 text-lg text-brand-100">{d.today_news > 1 ? "nouvelles actualités" : "nouvelle actualité"}</span>
        </div>
        <p className="mt-5 max-w-xl text-sm leading-relaxed text-brand-100/90">
          {d.unread_news > 0 ? `${d.unread_news} article(s) vous attendent encore. ` : "Vous avez tout lu. "}
          Dernière synchronisation : {d.last_sync ? `${timeAgo(d.last_sync)} (${formatDateTime(d.last_sync)})` : "aucune pour l'instant"}.
        </p>
      </section>

      <StatBand title="Chiffres clés" items={[
        { label: "Actualités collectées", value: d.total_news },
        { label: "Non lues", value: d.unread_news },
        { label: "Sources actives", value: d.active_sources },
        { label: "Catégories utilisées", value: cats.length },
      ]} />
      {isAdmin && (
        <StatBand title="Suivi de l'agent" items={[
          { label: "Utilisateurs", value: d.users_count },
          { label: "Sources en erreur", value: d.sources_in_error },
          { label: "En attente de traitement IA", value: d.pending_ai },
          { label: "Résumés en échec", value: d.summaries_failed },
        ]} />
      )}

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <section className="card p-5 lg:col-span-2">
          <h2 className="mb-4 font-serif text-lg font-semibold text-brand-900 dark:text-white">Évolution des actualités sur 30 jours</h2>
          <div className="h-64">
            <ResponsiveContainer>
              <AreaChart data={series} margin={{ left: -20, right: 8, top: 4 }}>
                <defs>
                  <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={BRAND} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={BRAND} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#B8CAE544" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#5F7599" }} interval={4} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#5F7599" }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey="count" name="Articles" stroke={BRAND} strokeWidth={2.5} fill="url(#areaFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="card p-5">
          <h2 className="mb-4 font-serif text-lg font-semibold text-brand-900 dark:text-white">Répartition par catégorie</h2>
          {cats.length === 0 ? <p className="py-16 text-center text-sm text-slate-500">Aucune actualité classée pour l'instant.</p> : (
            <div className="h-64">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={cats} dataKey="count" nameKey="name" innerRadius={52} outerRadius={82} paddingAngle={2} stroke="none">
                    {cats.map((c) => <Cell key={c.slug} fill={c.color} />)}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      <section className="card mt-4 p-5">
        <h2 className="mb-4 font-serif text-lg font-semibold text-brand-900 dark:text-white">Articles par catégorie</h2>
        <div className="h-72">
          <ResponsiveContainer>
            <BarChart data={d.by_category} layout="vertical" margin={{ left: 40 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#B8CAE544" horizontal={false} />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "#5F7599" }} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 11, fill: "#455C80" }} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "#2F6FE411" }} />
              <Bar dataKey="count" name="Articles" fill={BRAND} radius={[0, 6, 6, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
    </>
  );
}
