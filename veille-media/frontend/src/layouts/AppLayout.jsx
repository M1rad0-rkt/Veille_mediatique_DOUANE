import { useEffect, useState } from "react";
import { Activity, Archive, Bell, History, Layers, LayoutDashboard, LogOut, Menu, Moon, Newspaper, Radio, Search, Star, Sun, Tags, Users, X } from "lucide-react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import Brand from "../components/Brand";
import { useAuth } from "../contexts/AuthContext";
import { NewsPollProvider, useNewsPoll } from "../contexts/NewsPollContext";
import { useTheme } from "../contexts/ThemeContext";
import useAsync from "../hooks/useAsync";
import { categories } from "../services/endpoints";
import { NAV_LABELS } from "../utils/format";

// Menu latéral bleu encre : l'élément actif devient une pastille blanche, le reste se fond dans le bleu.
const linkCls = ({ isActive }) =>
  `flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${
    isActive ? "bg-white font-semibold text-brand-800 shadow-sm dark:bg-brand-600 dark:text-white"
             : "text-brand-100/85 hover:bg-white/10 hover:text-white"}`;

const GroupTitle = ({ children }) => <p className="mb-1 mt-6 px-3 text-xs font-medium text-brand-300/80">{children}</p>;

function Sidebar({ onNavigate }) {
  const { isAdmin } = useAuth();
  const { refreshKey } = useNewsPoll();
  const { data: groups } = useAsync(() => categories.nav(), [refreshKey]);
  const Item = ({ to, icon: Icon, children, count }) => (
    <NavLink to={to} end className={linkCls} onClick={onNavigate}>
      {({ isActive }) => (
        <>
          <span className="flex items-center gap-2.5">{Icon && <Icon className="h-4 w-4" />}{children}</span>
          {count != null && <span className={`text-xs tabular-nums ${isActive ? "text-brand-500 dark:text-brand-100" : "text-brand-200/60"}`}>{count}</span>}
        </>
      )}
    </NavLink>
  );
  return (
    <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-6">
      <Item to="/" icon={LayoutDashboard}>Tableau de bord</Item>
      <Item to="/actualites" icon={Newspaper}>Fil d'actualités</Item>
      <Item to="/sujets" icon={Layers}>Par sujet</Item>
      <GroupTitle>Catégories</GroupTitle>
      {(groups || []).map((g) => (
        <Item key={g.nav_group} to={`/categorie/${g.nav_group}`} count={g.count}>{NAV_LABELS[g.nav_group] || g.nav_group}</Item>
      ))}
      <GroupTitle>Mon espace</GroupTitle>
      <Item to="/favoris" icon={Star}>Favoris</Item>
      <Item to="/historique" icon={History}>Historique de lecture</Item>
      {isAdmin && (
        <>
          <GroupTitle>Administration</GroupTitle>
          <Item to="/admin/agent" icon={Activity}>Agent de collecte</Item>
          <Item to="/admin/actualites" icon={Archive}>Gestion des actualités</Item>
          <Item to="/admin/sources" icon={Radio}>Sources</Item>
          <Item to="/admin/categories" icon={Tags}>Catégories</Item>
          <Item to="/admin/utilisateurs" icon={Users}>Utilisateurs</Item>
        </>
      )}
    </nav>
  );
}

function Topbar({ onMenu }) {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const { newCount, acknowledge } = useNewsPoll();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const initials = (user.full_name || "?").split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200/80 bg-white/85 px-4 py-3 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/85">
      <button className="btn-ghost !p-2 lg:hidden" onClick={onMenu} aria-label="Ouvrir le menu"><Menu className="h-5 w-5" /></button>
      <form className="relative max-w-xl flex-1" onSubmit={(e) => { e.preventDefault(); navigate(`/actualites?q=${encodeURIComponent(q.trim())}`); }}>
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input className="input !rounded-full !border-transparent bg-slate-100 !py-2 pl-10 focus:!bg-white dark:bg-slate-800" placeholder="Rechercher dans les actualités"
               value={q} onChange={(e) => setQ(e.target.value)} aria-label="Recherche" />
      </form>
      <div className="ml-auto flex items-center gap-1">
        <button className="btn-ghost relative !p-2" title={newCount ? `${newCount} nouvelle(s) actualité(s)` : "Aucune nouvelle actualité"}
                onClick={() => { acknowledge(); navigate("/actualites"); }} aria-label="Nouvelles actualités">
          <Bell className="h-5 w-5" />
          {newCount > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-brand-600 px-1 text-center text-[10px] font-bold text-white ring-2 ring-white dark:ring-slate-950">{newCount > 99 ? "99+" : newCount}</span>}
        </button>
        <button className="btn-ghost !p-2" onClick={toggle} aria-label="Changer de thème">{theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}</button>
        <div className="mx-1 hidden items-center gap-2.5 border-l border-slate-200 pl-3 sm:flex dark:border-slate-800">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-800 dark:bg-brand-800 dark:text-brand-100" aria-hidden="true">{initials}</span>
          <div className="text-xs leading-tight">
            <p className="font-semibold">{user.full_name}</p>
            <p className="text-slate-500">{user.role === "admin" ? "Administrateur" : "Agent de communication"}</p>
          </div>
        </div>
        <button className="btn-ghost !p-2" onClick={logout} title="Se déconnecter" aria-label="Se déconnecter"><LogOut className="h-5 w-5" /></button>
      </div>
    </header>
  );
}

function Shell() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);
  return (
    <div className="relative min-h-screen lg:pl-64">
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-brand-900 transition-transform dark:border-r dark:border-slate-800 dark:bg-slate-900 lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex items-center justify-between px-5 py-5">
          <Brand light />
          <button className="btn-ghost !p-1 text-white hover:bg-white/10 lg:hidden" onClick={() => setOpen(false)} aria-label="Fermer le menu"><X className="h-5 w-5" /></button>
        </div>
        <Sidebar onNavigate={() => setOpen(false)} />
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-brand-950/50 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)} />}
      {/* Dégradé bleu vers blanc en haut de page : la page « sort » du bleu du menu */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-gradient-to-b from-brand-100/80 to-transparent dark:from-brand-900/30 lg:left-64" />
      <div className="relative">
        <Topbar onMenu={() => setOpen(true)} />
        <main className="mx-auto max-w-6xl p-4 sm:p-8"><Outlet /></main>
      </div>
    </div>
  );
}

export default function AppLayout() {
  return <NewsPollProvider><Shell /></NewsPollProvider>;
}
