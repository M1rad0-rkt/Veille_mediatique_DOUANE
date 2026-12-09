import { AlertTriangle, Loader2, X } from "lucide-react";

export const Spinner = ({ className = "" }) => <Loader2 className={`h-5 w-5 animate-spin text-brand-500 ${className}`} />;

export const Loading = () => <div className="flex justify-center py-16"><Spinner className="h-7 w-7" /></div>;

export const ErrorBox = ({ message, onRetry }) => (
  <div className="card flex items-center gap-3 border-red-200 p-4 text-sm text-red-700 dark:border-red-900 dark:text-red-300">
    <AlertTriangle className="h-5 w-5 shrink-0" />
    <span className="flex-1">{message}</span>
    {onRetry && <button className="btn-outline" onClick={onRetry}>Réessayer</button>}
  </div>
);

export const EmptyState = ({ title, hint }) => (
  <div className="rounded-xl border border-dashed border-brand-200 bg-white/60 p-12 text-center dark:border-slate-700 dark:bg-slate-900/40">
    <p className="font-serif text-lg font-medium text-brand-900 dark:text-white">{title}</p>
    {hint && <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">{hint}</p>}
  </div>
);

// Cartes factices pendant le chargement : la page garde sa forme au lieu de sauter.
export const NewsSkeleton = ({ count = 4 }) => (
  <div className="space-y-3" aria-busy="true" aria-label="Chargement des actualités">
    {Array.from({ length: count }, (_, i) => (
      <div key={i} className="card flex gap-4 p-5">
        <div className="flex-1 space-y-3">
          <div className="skeleton h-3 w-40 rounded" />
          <div className="skeleton h-5 w-4/5 rounded" />
          <div className="skeleton h-16 w-full rounded-lg" />
          <div className="skeleton h-5 w-28 rounded-full" />
        </div>
        <div className="skeleton hidden h-32 w-44 rounded-lg sm:block" />
      </div>
    ))}
  </div>
);

export const PageTitle = ({ title, subtitle, actions }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 className="page-title">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
    </div>
    <div className="flex flex-wrap gap-2">{actions}</div>
  </div>
);

export function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-950/50 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div className="card max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl p-6 shadow-lift" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-serif text-xl font-semibold text-brand-900 dark:text-white">{title}</h2>
          <button className="btn-ghost !p-1" onClick={onClose} aria-label="Fermer"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const Field = ({ label, children }) => (
  <label className="block"><span className="label">{label}</span>{children}</label>
);

const STATUS = {
  idle: ["Active", "bg-brand-100 text-brand-700 dark:bg-brand-900/60 dark:text-brand-200"],
  collecting: ["En cours de collecte", "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300"],
  error: ["Erreur", "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"],
  inactive: ["Désactivée", "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400"],
  success: ["Succès", "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"],
  partial: ["Partiel", "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"],
  running: ["En cours", "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300"],
};

export function StatusBadge({ status, active = true }) {
  const key = active === false ? "inactive" : status;
  const [label, cls] = STATUS[key] || [status, STATUS.inactive[1]];
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{label}</span>;
}
