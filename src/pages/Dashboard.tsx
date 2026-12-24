import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDuration, timeAgo } from '../api';
import { useApp, Spinner } from '../App';
import { problemBySlug } from '../../shared/content';
import { flawedArchitectures } from '../../shared/data/challenges';
import { ScorePill } from './Problems';

const titleOf = (slug: string) => problemBySlug.get(slug)?.title ?? flawedArchitectures.find((c) => `challenge:${c.slug}` === slug)?.title ?? (slug.startsWith('custom-') ? 'My question' : slug);

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return <div className="card p-4"><div className="label">{label}</div><div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>{sub && <div className="text-xs text-zinc-500">{sub}</div>}</div>;
}

function Heatmap({ calendar }: { calendar: Record<string, number> }) {
  const weeks = 20, days: { k: string; n: number }[] = [];
  const start = new Date(); start.setUTCDate(start.getUTCDate() - (weeks - 1) * 7 - start.getUTCDay());
  for (let i = 0; i < weeks * 7; i++) { const d = new Date(start); d.setUTCDate(start.getUTCDate() + i); const k = d.toISOString().slice(0, 10); days.push({ k, n: calendar[k] ?? 0 }); }
  const shade = (n: number) => n === 0 ? 'fill-zinc-100 dark:fill-zinc-800' : n === 1 ? 'fill-indigo-200 dark:fill-indigo-900' : n <= 3 ? 'fill-indigo-400 dark:fill-indigo-700' : 'fill-indigo-600 dark:fill-indigo-500';
  return (
    <svg viewBox={`0 0 ${weeks * 14} ${7 * 14}`} className="w-full" role="img" aria-label="Practice activity over the last 20 weeks">
      {days.map((d, i) => <rect key={d.k} x={Math.floor(i / 7) * 14} y={(i % 7) * 14} width="11" height="11" rx="2" className={shade(d.n)}><title>{`${d.k}: ${d.n} session${d.n === 1 ? '' : 's'}`}</title></rect>)}
    </svg>
  );
}

function Trend({ points }: { points: { score: number; slug: string; at: number }[] }) {
  if (points.length < 2) return <p className="py-6 text-center text-sm text-zinc-500">Submit a couple of solutions to see your trend.</p>;
  const w = 320, h = 90, x = (i: number) => (i / (points.length - 1)) * (w - 8) + 4, y = (s: number) => h - 6 - (s / 100) * (h - 12);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label="Score trend">
      {[25, 50, 75].map((g) => <line key={g} x1="0" x2={w} y1={y(g)} y2={y(g)} className="stroke-zinc-100 dark:stroke-zinc-800" />)}
      <polyline fill="none" strokeWidth="2" className="stroke-indigo-500" points={points.map((p, i) => `${x(i)},${y(p.score)}`).join(' ')} />
      {points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.score)} r="3" className="fill-indigo-500"><title>{`${titleOf(p.slug)}: ${p.score}`}</title></circle>)}
    </svg>
  );
}

export default function Dashboard() {
  const { user } = useApp();
  const [s, setS] = useState<any>(null);
  const [daily, setDaily] = useState<{ done: string[] } | null>(null);
  useEffect(() => { api('/stats').then(setS); api('/daily').then(setDaily); }, []);
  if (!s) return <Spinner />;
  const first = s.recent.length === 0;
  return (
    <div className="mx-auto max-w-6xl space-y-5 p-6 fade-in">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h1 className="text-xl font-semibold">Hi {user?.name.split(' ')[0]}</h1><p className="text-sm text-zinc-500">{first ? 'Start with a classic: open Parking Lot and design it on the whiteboard.' : `${s.goal.thisWeek} of ${s.goal.weeklyTarget} sessions this week.`}</p></div>
        <div className="flex gap-2"><Link className="btn-outline" to="/interview">Start timed interview</Link><Link className="btn-primary" to={first ? '/problems/parking-lot' : '/problems?kind=LLD'}>{first ? 'Open Parking Lot' : 'Practise a problem'}</Link></div>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Stat label="Streak" value={`${s.streak}d`} sub={`Best ${s.bestStreak}d`} />
        <Stat label="Solved" value={s.totalSolved} sub="score ≥ 50" />
        <Stat label="LLD" value={`${s.lld.solved}/${s.lld.total}`} />
        <Stat label="HLD" value={`${s.hld.solved}/${s.hld.total}`} />
        <Stat label="Practice" value={`${s.hours}h`} />
        <Stat label="Avg score" value={s.avgScore ?? '—'} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-4 lg:col-span-2"><div className="mb-2 flex justify-between"><div className="label">Activity</div><div className="text-xs text-zinc-500">last 20 weeks</div></div><Heatmap calendar={s.calendar} /></div>
        <div className="card p-4"><div className="label mb-2">Score trend</div><Trend points={s.scoreTrend} /></div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-4">
          <div className="mb-2 flex justify-between"><div className="label">Today's challenge</div><Link to="/daily" className="text-xs text-indigo-600">Open</Link></div>
          <ul className="space-y-1.5 text-sm">{[['lld', 'LLD question'], ['hld', 'HLD question'], ['concept', 'Concept question'], ['pattern', 'Pattern question']].map(([k, l]) => <li key={k} className="flex items-center gap-2"><span className={`h-4 w-4 rounded-full border ${daily?.done.includes(k) ? 'border-emerald-500 bg-emerald-500' : 'border-zinc-300 dark:border-zinc-700'}`} />{l}</li>)}</ul>
          <div className="mt-4"><div className="label mb-1">Weekly goal</div><div className="h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800"><div className="h-1.5 rounded-full bg-indigo-500" style={{ width: `${Math.min(100, (s.goal.thisWeek / s.goal.weeklyTarget) * 100)}%` }} /></div><div className="mt-1 text-xs text-zinc-500">{s.goal.thisWeek}/{s.goal.weeklyTarget} sessions · change in Settings</div></div>
        </div>
        <div className="card p-4">
          <div className="label mb-2">Weak spots</div>
          {s.weakDimensions.length === 0 ? <p className="text-sm text-zinc-500">Appears after your first evaluated submission.</p> : (
            <div className="space-y-2">{s.weakDimensions.slice(0, 5).map((d: any) => <div key={d.name}><div className="flex justify-between text-sm"><span>{d.name}</span><span className="tabular-nums text-zinc-500">{d.score}/10</span></div><div className="h-1 rounded-full bg-zinc-100 dark:bg-zinc-800"><div className={`h-1 rounded-full ${d.score >= 7 ? 'bg-emerald-500' : d.score >= 4.5 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${d.score * 10}%` }} /></div></div>)}</div>
          )}
          {!!s.weakTags.length && <div className="mt-3 flex flex-wrap gap-1">{s.weakTags.slice(0, 6).map((t: any) => <span key={t.name} className="badge">{t.name}</span>)}</div>}
          {!!s.recommended.length && <div className="mt-3"><div className="label mb-1">Practise next</div>{s.recommended.map((slug: string) => <Link key={slug} to={`/problems/${slug}`} className="block text-sm text-indigo-600 hover:underline">{titleOf(slug)}</Link>)}</div>}
        </div>
        <div className="card p-4">
          <div className="mb-2 flex justify-between"><div className="label">Recent sessions</div><Link to="/history" className="text-xs text-indigo-600">All</Link></div>
          {s.recent.length === 0 ? <p className="text-sm text-zinc-500">No sessions yet.</p> : <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">{s.recent.map((r: any) => (
            <li key={r.id}><Link to={r.submitted && !r.slug.startsWith('challenge:') ? `/attempts/${r.id}` : r.slug.startsWith('challenge:') ? '/challenges' : `/practice/${r.slug}?mode=${r.mode}`} className="flex items-center gap-2 py-1.5 hover:text-indigo-600">
              <span className="min-w-0 flex-1 truncate">{titleOf(r.slug)}</span><span className="text-xs text-zinc-400">{r.mode}</span><span className="w-12 text-right text-xs text-zinc-400">{timeAgo(r.startedAt)}</span><span className="w-6 text-right">{r.submitted ? <ScorePill s={r.score} /> : <span className="text-xs text-amber-500" title="In progress">…</span>}</span>
            </Link></li>))}</ul>}
        </div>
      </div>
      <div className="card p-4">
        <div className="label mb-3">Achievements · {s.achievements.filter((a: any) => a.earned).length}/{s.achievements.length}</div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{s.achievements.map((a: any) => (
          <div key={a.id} className={`rounded-md border p-3 ${a.earned ? 'border-indigo-200 bg-indigo-50/60 dark:border-indigo-900 dark:bg-indigo-950/30' : 'border-zinc-200 opacity-60 dark:border-zinc-800'}`}><div className="text-sm font-medium">{a.earned ? '★ ' : ''}{a.title}</div><div className="text-xs text-zinc-500">{a.desc}</div></div>
        ))}</div>
      </div>
      <p className="text-xs text-zinc-400">Total practice time {fmtDuration(Math.round(s.hours * 3600))}.</p>
    </div>
  );
}
