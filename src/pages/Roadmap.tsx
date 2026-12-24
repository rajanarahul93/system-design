import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useApp, Spinner, type User } from '../App';
import { useProgress } from './Courses';
import { courses, readMinutes } from '../../shared/data/courses';
import { planItems, schedule, type PlanInput } from '../../shared/roadmap';
import { problemBySlug } from '../../shared/content';

const today = () => new Date().toISOString().slice(0, 10);
const fmt = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });

export default function Roadmap() {
  const { user, setUser } = useApp();
  const saved = user?.settings.roadmap as PlanInput | undefined;
  const [input, setInput] = useState<PlanInput>(saved ?? { track: 'both', level: 'L2', hoursPerWeek: 6, start: today() });
  const [solved, setSolved] = useState<Set<string> | null>(null);
  const [msg, setMsg] = useState('');
  const { loaded, isDone } = useProgress();
  useEffect(() => { api<{ problem_slug: string; score: number | null }[]>('/attempts').then((a) => setSolved(new Set(a.filter((x) => (x.score ?? 0) >= 50).map((x) => x.problem_slug)))).catch(() => setSolved(new Set())); }, []);
  const weeks = useMemo(() => schedule(planItems(courses, input, readMinutes), input), [input]);
  if (!loaded || !solved) return <Spinner />;
  const done = (it: (typeof weeks)[number]['items'][number]) => (it.type === 'chapter' ? isDone(it.chapter) : solved.has(it.slug));
  const all = weeks.flatMap((w) => w.items), finished = all.filter(done).length;
  const totalH = all.reduce((s, x) => s + x.minutes, 0) / 60;
  const current = weeks.find((w) => w.items.some((x) => !done(x)));
  const set = (patch: Partial<PlanInput>) => { setInput({ ...input, ...patch }); setMsg(''); };
  const save = async () => { try { setUser(await api<User>('/me', { method: 'PUT', body: { settings: { roadmap: input } } })); setMsg('Plan saved'); } catch (e: any) { setMsg(e.message); } };
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6 fade-in">
      <div><h1 className="text-xl font-semibold">Study roadmap</h1><p className="text-sm text-zinc-500">Pick a track, the deepest level you are aiming for and the hours you have each week. You get every chapter and practice problem in order, week by week, with dates.</p></div>
      <div className="card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <label className="text-sm"><span className="label">Track</span>
          <select className="input mt-1" value={input.track} onChange={(e) => set({ track: e.target.value as PlanInput['track'] })}><option value="both">HLD + LLD</option><option value="hld">HLD only</option><option value="lld">LLD only</option></select></label>
        <label className="text-sm"><span className="label">Target level</span>
          <select className="input mt-1" value={input.level} onChange={(e) => set({ level: e.target.value as PlanInput['level'] })}><option value="L1">L1 Foundation (junior)</option><option value="L2">L2 Core (mid / senior)</option><option value="L3">L3 Advanced (senior+ / staff)</option></select></label>
        <label className="text-sm"><span className="label">Hours per week: {input.hoursPerWeek}</span>
          <input type="range" min={2} max={20} value={input.hoursPerWeek} className="mt-3 w-full" onChange={(e) => set({ hoursPerWeek: Number(e.target.value) })} /></label>
        <label className="text-sm"><span className="label">Start date</span>
          <input type="date" className="input mt-1" value={input.start} onChange={(e) => e.target.value && set({ start: e.target.value })} /></label>
        <div className="flex flex-col justify-end gap-1"><button className="btn-primary" onClick={save}>Save plan</button>{msg && <span className="text-xs text-zinc-500" role="status">{msg}</span>}</div>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        {[['Weeks', weeks.length], ['Study time', `${totalH.toFixed(0)} hr`], ['Finish by', weeks.length ? fmt(weeks[weeks.length - 1].end) : '—'], ['Done', `${finished}/${all.length}`]].map(([k, v]) => <div key={k} className="card p-4"><div className="label">{k}</div><div className="mt-1 text-lg font-semibold">{v}</div></div>)}
      </div>
      {weeks.map((w) => {
        const wDone = w.items.filter(done).length;
        return (
          <section key={w.index} className={`card overflow-hidden ${w === current ? 'border-indigo-400' : ''}`}>
            <div className="flex items-center gap-3 border-b border-zinc-200 px-4 py-2.5 dark:border-zinc-800">
              <div className="font-semibold">Week {w.index + 1}</div><div className="text-xs text-zinc-500">{fmt(w.start)} – {fmt(w.end)} · {(w.minutes / 60).toFixed(1)} hr</div>
              {w === current && <span className="badge !bg-indigo-100 !text-indigo-700">This is next</span>}
              <span className="ml-auto text-xs text-zinc-500">{wDone}/{w.items.length} done</span>
            </div>
            {w.items.map((it) => {
              const ok = done(it);
              const p = it.type === 'problem' ? problemBySlug.get(it.slug) : undefined;
              const to = it.type === 'chapter' ? `/courses/${it.course}/${it.chapter.slug}` : `/problems/${it.slug}`;
              return (
                <Link key={it.type === 'chapter' ? it.chapter.slug : it.slug} to={to} className="flex items-center gap-3 border-b border-zinc-100 px-4 py-2 text-sm last:border-0 hover:bg-zinc-50 dark:border-zinc-800/60 dark:hover:bg-zinc-800/40">
                  <span className={`w-4 text-center ${ok ? 'text-emerald-500' : 'text-zinc-300 dark:text-zinc-700'}`} aria-label={ok ? 'Done' : 'To do'}>{ok ? '✓' : '○'}</span>
                  <span className="badge w-14 justify-center">{it.type === 'chapter' ? 'Read' : 'Practise'}</span>
                  <span className={`min-w-0 flex-1 truncate ${ok ? 'text-zinc-400 line-through' : ''}`}>{it.type === 'chapter' ? it.chapter.title : p?.title ?? it.slug}</span>
                  <span className="hidden text-xs text-zinc-400 sm:inline">{it.course.toUpperCase()} · {it.module}</span>
                  <span className="w-14 text-right text-xs text-zinc-400">{it.minutes} min</span>
                </Link>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
