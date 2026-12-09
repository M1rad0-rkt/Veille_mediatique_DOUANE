import { AlertTriangle, Eye, EyeOff, Lock, Mail, Moon, Sun } from "lucide-react";
import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import Brand from "../components/Brand";
import { Spinner } from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { useTheme } from "../contexts/ThemeContext";
import { errorMessage } from "../services/api";

// Ondes concentriques : le signal d'un flux qu'on capte. Décor pur (aria-hidden), animé une seule fois.
function Waves() {
  const radii = [90, 170, 250, 330, 410, 490];
  return (
    <svg aria-hidden="true" viewBox="0 0 600 700" preserveAspectRatio="xMaxYMax slice" className="absolute inset-0 h-full w-full">
      <defs>
        <radialGradient id="glow" cx="78%" cy="82%" r="75%">
          <stop offset="0%" stopColor="#5C95F5" stopOpacity="0.55" />
          <stop offset="60%" stopColor="#1E58C8" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#0E2A66" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="600" height="700" fill="url(#glow)" />
      {radii.map((r, i) => (
        <circle key={r} cx="468" cy="574" r={r} fill="none" stroke="#fff" strokeOpacity={0.22 - i * 0.03} strokeWidth="1.5"
                className="wave" style={{ animationDelay: `${i * 110}ms` }} />
      ))}
      <circle cx="468" cy="574" r="7" fill="#fff" />
    </svg>
  );
}

export default function Login() {
  const { user, login } = useAuth();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={location.state?.from?.pathname || "/"} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError("");
    try { await login(email, password); navigate(location.state?.from?.pathname || "/", { replace: true }); }
    catch (err) { setError(errorMessage(err, "Connexion impossible")); }
    finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.15fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-brand-950 via-brand-900 to-brand-700 p-12 text-white lg:flex">
        <Waves />
        <Brand light className="relative" />
        <div className="relative max-w-lg">
          <h2 className="font-serif text-5xl font-semibold leading-[1.08] tracking-tight">La presse malgache, réunie en un seul fil.</h2>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-brand-100/90">
            Les nouvelles publications sont collectées pour vous, classées par thème et résumées. Chaque résumé renvoie à l'article original.
          </p>
        </div>
        <p className="relative text-sm text-brand-200/80">Accès réservé aux équipes de communication.</p>
      </aside>

      <main className="relative flex items-center justify-center bg-white px-6 py-12 dark:bg-slate-950">
        <button onClick={toggle} className="btn-ghost absolute right-4 top-4 !p-2" aria-label="Changer de thème">
          {theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </button>
        <form onSubmit={submit} className="w-full max-w-sm">
          <Brand className="mb-10 lg:hidden" />
          <h1 className="font-serif text-3xl font-semibold tracking-tight text-brand-900 dark:text-white">Connexion</h1>
          <p className="mt-2 text-slate-500">Entrez vos identifiants pour accéder à la veille.</p>

          <div className="mt-8 space-y-4">
            <label className="block">
              <span className="label">Adresse e-mail</span>
              <span className="relative block">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input className="input !py-2.5 pl-10" type="email" autoComplete="username" required autoFocus placeholder="prenom.nom@entreprise.mg"
                       value={email} onChange={(e) => setEmail(e.target.value)} />
              </span>
            </label>
            <label className="block">
              <span className="label">Mot de passe</span>
              <span className="relative block">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input className="input !py-2.5 pl-10 pr-11" type={show ? "text" : "password"} autoComplete="current-password" required
                       value={password} onChange={(e) => setPassword(e.target.value)} />
                <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-2 text-slate-400 hover:text-brand-600">
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </span>
            </label>
          </div>

          {error && (
            <p role="alert" className="mt-4 flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
            </p>
          )}

          <button className="btn-primary mt-6 w-full !py-2.5 text-base" disabled={busy}>
            {busy && <Spinner className="!text-white" />} Se connecter
          </button>
          <p className="mt-6 text-center text-sm text-slate-500">Pas encore de compte ? Demandez-en un à votre administrateur.</p>
        </form>
      </main>
    </div>
  );
}
