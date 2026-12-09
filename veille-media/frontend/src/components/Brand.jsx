// Logo : le symbole du flux (RSS) dans un carré bleu, car c'est exactement ce que fait l'outil : suivre des flux de presse.
export function BrandMark({ className = "h-9 w-9" }) {
  return (
    <svg viewBox="0 0 32 32" className={className} role="img" aria-label="Veille Média">
      <rect width="32" height="32" rx="9" className="fill-brand-600" />
      <circle cx="10.5" cy="21.5" r="2.4" fill="#fff" />
      <path d="M10.5 14.2a7.3 7.3 0 0 1 7.3 7.3M10.5 8a13.5 13.5 0 0 1 13.5 13.5" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export default function Brand({ light = false, className = "" }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <BrandMark />
      <span className={`font-serif text-xl font-semibold tracking-tight ${light ? "text-white" : "text-brand-900 dark:text-white"}`}>Veille Média</span>
    </span>
  );
}
