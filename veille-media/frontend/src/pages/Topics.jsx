import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import Filters from "../components/Filters";
import Pagination from "../components/Pagination";
import TopicCard from "../components/TopicCard";
import { EmptyState, ErrorBox, NewsSkeleton, PageTitle } from "../components/ui";
import { useNewsPoll } from "../contexts/NewsPollContext";
import useAsync from "../hooks/useAsync";
import { categories as categoriesApi, sources as sourcesApi, topics as topicsApi } from "../services/endpoints";

export default function Topics() {
  const [params, setSearch] = useSearchParams();
  const { refreshKey } = useNewsPoll();
  const setParams = useCallback((changes) => {
    setSearch((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      if (!("page" in changes)) next.delete("page");
      return next;
    }, { replace: true });
  }, [setSearch]);

  const { data: cats } = useAsync(() => categoriesApi.list(), []);
  const { data: srcs } = useAsync(() => sourcesApi.list(), []);
  const query = useMemo(() => ({
    q: params.get("q"), category: params.get("category"), source_id: params.get("source_id"),
    date_from: params.get("date_from"), date_to: params.get("date_to"), page: params.get("page") || 1, page_size: 10,
  }), [params]);
  const { data, loading, error, reload } = useAsync(() => topicsApi.list(query), [query, refreshKey]);

  return (
    <>
      <PageTitle title="Par sujet" subtitle="Les articles qui parlent du même événement, réunis sous un seul résumé" />
      <Filters params={params} setParams={setParams} categories={cats || []} sources={srcs || []} hideStatus />
      {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <NewsSkeleton count={3} /> : (
        <>
          {data.items.length === 0 ? (
            <EmptyState title="Aucun sujet pour l'instant"
                        hint="Un sujet apparaît quand au moins deux articles récents traitent du même événement. Les articles isolés restent dans le fil d'actualités." />
          ) : (
            <div className={`space-y-3 transition-opacity ${loading ? "opacity-60" : ""}`}>{data.items.map((t) => <TopicCard key={t.id} topic={t} />)}</div>
          )}
          <Pagination page={data.page} pages={data.pages} total={data.total} onPage={(p) => { setParams({ page: String(p) }); window.scrollTo({ top: 0 }); }} />
        </>
      )}
    </>
  );
}
