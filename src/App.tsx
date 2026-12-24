import { createContext, useContext, useEffect, useState, lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Routes, Route, NavLink, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from './api';

export type User = { id: number; email: string; name: string; settings: { customComponents?: { name: string; description?: string }[]; weeklyTarget?: number; [k: string]: any } };
type Ctx = { user: User | null; setUser: (u: User | null) => void; theme: 'light' | 'dark'; toggleTheme: () => void };
const AppCtx = createContext<Ctx>(null as any);
export const useApp = () => useContext(AppCtx);

const Auth = lazy(() => import('./pages/Auth'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Problems = lazy(() => import('./pages/Problems'));
const ProblemDetail = lazy(() => import('./pages/Problems').then((m) => ({ default: m.ProblemDetail })));
const Workspace = lazy(() => import('./pages/Workspace'));
const Result = lazy(() => import('./pages/Result'));
const InterviewSetup = lazy(() => import('./pages/Problems').then((m) => ({ default: m.InterviewSetup })));
const Learn = lazy(() => import('./pages/Learn'));
const LearnPath = lazy(() => import('./pages/Learn').then((m) => ({ default: m.LearnPath })));
const CourseOverview = lazy(() => import('./pages/Courses').then((m) => ({ default: m.CourseOverview })));
const ChapterPage = lazy(() => import('./pages/Courses').then((m) => ({ default: m.ChapterPage })));
const Roadmap = lazy(() => import('./pages/Roadmap'));
const IncidentLab = lazy(() => import('./pages/Incidents'));
const IncidentRun = lazy(() => import('./pages/Incidents').then((m) => ({ default: m.IncidentRun })));
const Patterns = lazy(() => import('./pages/Learn').then((m) => ({ default: m.Patterns })));
const Daily = lazy(() => import('./pages/Learn').then((m) => ({ default: m.Daily })));
const Challenges = lazy(() => import('./pages/Challenges'));
const ChallengeWorkspace = lazy(() => import('./pages/Challenges').then((m) => ({ default: m.ChallengeWorkspace })));
const WhatIf = lazy(() => import('./pages/Challenges').then((m) => ({ default: m.WhatIf })));
const Boards = lazy(() => import('./pages/Boards'));
const BoardPage = lazy(() => import('./pages/Boards').then((m) => ({ default: m.BoardPage })));
const Replay = lazy(() => import('./pages/Boards').then((m) => ({ default: m.Replay })));
const Shared = lazy(() => import('./pages/Boards').then((m) => ({ default: m.Shared })));
const Community = lazy(() => import('./pages/Boards').then((m) => ({ default: m.Community })));
const Settings = lazy(() => import('./pages/Settings'));
const MyProblems = lazy(() => import('./pages/Settings').then((m) => ({ default: m.MyProblems })));
const History = lazy(() => import('./pages/Settings').then((m) => ({ default: m.History })));

const NAV = [
  { group: 'Practice', items: [['/', 'Dashboard'], ['/problems?kind=LLD', 'LLD problems'], ['/problems?kind=HLD', 'HLD problems'], ['/interview', 'Timed interview'], ['/daily', 'Daily challenge']] },
  { group: 'Build', items: [['/boards', 'My boards'], ['/challenges', 'Fix the architecture'], ['/what-if', 'What-if simulator'], ['/incidents', 'Incident lab'], ['/my-problems', 'My questions']] },
  { group: 'Learn', items: [['/learn', 'Learning centre'], ['/courses/hld', 'HLD course'], ['/courses/lld', 'LLD course'], ['/roadmap', 'Roadmap'], ['/patterns', 'Design patterns'], ['/community', 'Community']] },
] as const;

function Shell({ children }: { children: ReactNode }) {
  const { user, setUser, theme, toggleTheme } = useApp();
  const loc = useLocation(), nav = useNavigate();
  const full = /^\/(practice|boards\/\d|challenges\/|replay|s\/)/.test(loc.pathname); // canvas pages get the whole screen
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [loc.pathname]);
  const active = (to: string) => { const [p, q] = to.split('?'); return loc.pathname === p && (!q || loc.search === `?${q}`); };
  return (
    <div className="flex h-full">
      {!full && (
        <aside className={`${open ? 'flex' : 'hidden'} md:flex fixed md:static inset-y-0 left-0 z-40 w-56 shrink-0 flex-col border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900`}>
          <div className="flex h-12 items-center gap-2 px-4 font-semibold"><Logo /> DesignDojo</div>
          <nav className="flex-1 overflow-y-auto px-2 pb-4">
            {NAV.map((g) => (
              <div key={g.group} className="mt-4">
                <div className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">{g.group}</div>
                {g.items.map(([to, label]) => (
                  <NavLink key={to} to={to} className={() => `block rounded-md px-2 py-1.5 text-sm ${active(to) ? 'bg-zinc-100 font-medium text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100' : 'text-zinc-600 hover:bg-zinc-50 dark:text-zinc-400 dark:hover:bg-zinc-800/60'}`}>{label}</NavLink>
                ))}
              </div>
            ))}
          </nav>
          <div className="border-t border-zinc-200 p-2 dark:border-zinc-800">
            <NavLink to="/history" className="block rounded-md px-2 py-1.5 text-sm text-zinc-600 hover:bg-zinc-50 dark:text-zinc-400 dark:hover:bg-zinc-800/60">History</NavLink>
            <NavLink to="/settings" className="block rounded-md px-2 py-1.5 text-sm text-zinc-600 hover:bg-zinc-50 dark:text-zinc-400 dark:hover:bg-zinc-800/60">Settings</NavLink>
            <div className="mt-1 flex items-center justify-between px-2 text-xs text-zinc-500">
              <span className="truncate">{user?.name}</span>
              <div className="flex gap-1">
                <button className="btn-ghost h-7 px-2" onClick={toggleTheme} aria-label="Toggle theme">{theme === 'dark' ? '☀' : '☾'}</button>
                <button className="btn-ghost h-7 px-2" onClick={async () => { await api('/auth/logout', { body: {} }); setUser(null); nav('/login'); }}>Log out</button>
              </div>
            </div>
          </div>
        </aside>
      )}
      <main className="min-w-0 flex-1 overflow-y-auto">
        {!full && <button className="btn-outline m-3 md:hidden" onClick={() => setOpen(!open)}>☰ Menu</button>}
        {children}
      </main>
    </div>
  );
}

export const Logo = () => <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden><rect width="32" height="32" rx="8" fill="#4f46e5" /><path d="M9 10h6v12H9zM17 10h6v5h-6zM17 17h6v5h-6z" fill="white" /></svg>;
export const Spinner = () => <div className="flex h-full min-h-40 items-center justify-center text-sm text-zinc-400">Loading…</div>;

function Protected({ children }: { children: ReactNode }) {
  const { user } = useApp(), loc = useLocation();
  return user ? <Shell>{children}</Shell> : <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(document.documentElement.classList.contains('dark') ? 'dark' : 'light');
  useEffect(() => { api<User>('/me').then(setUser).catch(() => {}).finally(() => setLoaded(true)); }, []);
  const toggleTheme = () => { const t = theme === 'dark' ? 'light' : 'dark'; setTheme(t); localStorage.theme = t; document.documentElement.classList.toggle('dark', t === 'dark'); };
  if (!loaded) return <Spinner />;
  const P = (el: ReactNode) => <Protected>{el}</Protected>;
  return (
    <AppCtx.Provider value={{ user, setUser, theme, toggleTheme }}>
      <BrowserRouter>
        <Suspense fallback={<Spinner />}>
          <Routes>
            <Route path="/login" element={<Auth mode="login" />} />
            <Route path="/register" element={<Auth mode="register" />} />
            <Route path="/" element={P(<Dashboard />)} />
            <Route path="/problems" element={P(<Problems />)} />
            <Route path="/problems/:slug" element={P(<ProblemDetail />)} />
            <Route path="/practice/:slug" element={P(<Workspace />)} />
            <Route path="/attempts/:id" element={P(<Result />)} />
            <Route path="/interview" element={P(<InterviewSetup />)} />
            <Route path="/learn" element={P(<Learn />)} />
            <Route path="/learn/:slug" element={P(<LearnPath />)} />
            <Route path="/courses/:course" element={P(<CourseOverview />)} />
            <Route path="/courses/:course/:chapter" element={P(<ChapterPage />)} />
            <Route path="/roadmap" element={P(<Roadmap />)} />
            <Route path="/incidents" element={P(<IncidentLab />)} />
            <Route path="/incidents/:slug" element={P(<IncidentRun />)} />
            <Route path="/patterns" element={P(<Patterns />)} />
            <Route path="/patterns/:slug" element={P(<Patterns />)} />
            <Route path="/daily" element={P(<Daily />)} />
            <Route path="/challenges" element={P(<Challenges />)} />
            <Route path="/challenges/:slug" element={P(<ChallengeWorkspace />)} />
            <Route path="/what-if" element={P(<WhatIf />)} />
            <Route path="/boards" element={P(<Boards />)} />
            <Route path="/boards/:id" element={P(<BoardPage />)} />
            <Route path="/replay/:id" element={P(<Replay />)} />
            <Route path="/community" element={P(<Community />)} />
            <Route path="/my-problems" element={P(<MyProblems />)} />
            <Route path="/history" element={P(<History />)} />
            <Route path="/settings" element={P(<Settings />)} />
            <Route path="/s/:token" element={<Shared />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AppCtx.Provider>
  );
}
