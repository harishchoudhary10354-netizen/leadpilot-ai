import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { supabase } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Button, cx, Logo } from './ui';
import { AlertBell } from './AlertBell';

export function MarketingLayout() {
  const { session } = useAuth();
  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-20 border-b border-slate-100 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Link to="/"><Logo /></Link>
          <nav className="flex items-center gap-1 text-sm sm:gap-4">
            <a href="/#how" className="hidden text-slate-600 hover:text-navy-900 sm:block">How it works</a>
            <Link to="/pricing" className="text-slate-600 hover:text-navy-900">Pricing</Link>
            {session ? (
              <Link to="/app"><Button>Open app</Button></Link>
            ) : (
              <>
                <Link to="/login" className="px-2 text-slate-600 hover:text-navy-900">Log in</Link>
                <Link to="/register"><Button>Start free</Button></Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <Outlet />
      <footer className="border-t border-slate-100 py-10 text-center text-sm text-slate-500">
        © {new Date().getFullYear()} LeadPilot AI · AI output is decision support and must be reviewed before use.
      </footer>
    </div>
  );
}

const nav = [
  { to: '/app', label: 'Dashboard', end: true },
  { to: '/app/today', label: 'Today' },
  { to: '/app/pipeline', label: 'Pipeline' },
  { to: '/app/leads', label: 'Leads' },
  { to: '/app/analyze', label: 'AI analysis' },
  { to: '/app/leads/new', label: 'Add lead' },
  { to: '/app/settings', label: 'Settings' },
];

/** True on screens wide enough to show the sidebar (Tailwind's lg). */
function useIsDesktop() {
  const q = '(min-width: 1024px)';
  const [desk, setDesk] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setDesk(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return desk;
}

export function AppLayout() {
  const [open, setOpen] = useState(false);
  const desktop = useIsDesktop();
  const navigate = useNavigate();
  const { session } = useAuth();
  const logout = async () => { await supabase.auth.signOut(); navigate('/login'); };

  const links = (
    <nav className="flex flex-col gap-1">
      {nav.map((n) => (
        <NavLink key={n.to} to={n.to} end={n.end ?? n.to === '/app/leads'} onClick={() => setOpen(false)}
          className={({ isActive }) => cx('rounded-lg px-3 py-2 text-sm font-medium transition', isActive ? 'bg-navy-700 text-white' : 'text-slate-300 hover:bg-navy-800 hover:text-white')}>
          {n.label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen lg:pl-60">
      <aside className={cx('fixed inset-y-0 left-0 z-30 w-60 flex-col bg-navy-900 p-4 lg:flex', open ? 'flex' : 'hidden')}>
        <div className="mb-8 flex items-center justify-between pl-2 pt-1">
          <Link to="/app"><Logo light /></Link>
          {desktop && <AlertBell light />}
        </div>
        {links}
        <div className="mt-auto border-t border-navy-700 pt-4">
          <p className="truncate px-3 text-xs text-slate-400">{session?.user.email}</p>
          <button onClick={logout} className="mt-2 w-full rounded-lg px-3 py-2 text-left text-sm text-slate-300 hover:bg-navy-800 hover:text-white">Log out</button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-20 bg-navy-950/50 lg:hidden" onClick={() => setOpen(false)} />}
      <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
        <Logo />
        <div className="flex items-center gap-1">
          {!desktop && <AlertBell />}
          <Button variant="ghost" aria-label="Open menu" onClick={() => setOpen(true)}>☰</Button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-8"><Outlet /></main>
    </div>
  );
}
