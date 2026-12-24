import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { Spinner } from '../App';
import Board from '../components/Board';
import { graphToElements } from '../lib/diagram';
import { flawedArchitectures, whatIfScenarios } from '../../shared/data/challenges';
import { DiffBadge } from './Problems';
import { WhatIfCard } from './Result';

export default function Challenges() {
  const [scores, setScores] = useState<Record<string, number>>({});
  useEffect(() => { api<any[]>('/attempts').then((rows) => { const m: Record<string, number> = {}; for (const r of rows) if (r.problem_slug.startsWith('challenge:')) m[r.problem_slug.slice(10)] = Math.max(m[r.problem_slug.slice(10)] ?? 0, r.score ?? 0); setScores(m); }); }, []);
  return (
    <div className="mx-auto max-w-5xl p-6 fade-in">
      <h1 className="text-xl font-semibold">Fix the architecture</h1>
      <p className="text-sm text-zinc-500">Each design below has real problems: single points of failure, bottlenecks, security holes, wrong service boundaries. Find them, then redraw it.</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {flawedArchitectures.map((c) => (
          <Link key={c.slug} to={`/challenges/${c.slug}`} className="card p-4 hover:border-indigo-400">
            <div className="flex items-center gap-2"><span className="font-medium">{c.title}</span><DiffBadge d={c.difficulty} />{scores[c.slug] != null && <span className="ml-auto text-xs text-zinc-500">best {scores[c.slug]}</span>}</div>
            <p className="mt-1 line-clamp-2 text-xs text-zinc-500">{c.description}</p>
            <div className="mt-2 text-[11px] text-zinc-400">{c.issues.length} issues to find</div>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function ChallengeWorkspace() {
  const { slug } = useParams();
  const c = flawedArchitectures.find((x) => x.slug === slug);
  const [board, setBoard] = useState<any>(null);
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [started] = useState(Date.now());
  const improved = useMemo(() => c && graphToElements(c.improved), [c]);
  useEffect(() => {
    if (!c) return;
    (async () => {
      const list = await api<any[]>(`/boards?problem=challenge:${c.slug}`);
      setBoard(list.length ? await api(`/boards/${list[0].id}`) : await api('/boards', { body: { problemSlug: `challenge:${c.slug}`, title: `Fix: ${c.title}`, mode: 'hld', scene: { elements: graphToElements(c.graph) } } }));
    })();
  }, [c?.slug]);
  if (!c) return <div className="p-8">Challenge not found.</div>;
  if (!board) return <Spinner />;
  const reset = async () => { if (!confirm('Reset the board to the original flawed design?')) return; const b = await api('/boards', { body: { problemSlug: `challenge:${c.slug}`, title: `Fix: ${c.title}`, mode: 'hld', scene: { elements: graphToElements(c.graph) } } }); setBoard(b); };
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-zinc-200 bg-white px-3 dark:border-zinc-800 dark:bg-zinc-900">
        <Link to="/challenges" className="btn-ghost px-2">←</Link><span className="text-sm font-semibold">{c.title}</span><DiffBadge d={c.difficulty} />
        <button className="btn-ghost ml-auto" onClick={reset}>Reset board</button>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="w-[360px] shrink-0 overflow-y-auto border-r border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-sm">{c.description}</p>
          <p className="mt-3 text-xs text-zinc-500">Look for: single points of failure · database bottlenecks · security issues · scalability problems · incorrect service boundaries. Edit the board to show your redesign — labels you add are graded too.</p>
          {!result ? (
            <>
              <textarea className="textarea mt-3 h-64 text-sm" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder={'1. SPOF: …  Fix: …\n2. Bottleneck: …  Fix: …\n3. Security: …'} />
              <button className="btn-primary mt-2 w-full" disabled={busy || answer.trim().length < 20} onClick={async () => { setBusy(true); try { setResult(await api(`/challenges/${c.slug}/submit`, { body: { answer, boardId: board.id, startedAt: started } })); } finally { setBusy(false); } }}>{busy ? 'Grading…' : 'Submit findings'}</button>
            </>
          ) : (
            <div className="mt-3 space-y-3 fade-in">
              <div className="text-2xl font-semibold tabular-nums">{result.score}<span className="text-sm font-normal text-zinc-500">/100</span></div>
              {result.issues.map((i: any, k: number) => (
                <div key={k} className={`rounded-md border p-3 text-sm ${i.score >= 6 ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30' : 'border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/30'}`}>
                  <div className="flex justify-between"><span className="label">{i.type}</span><span className="tabular-nums text-xs">{i.score}/10</span></div>
                  <p className="mt-1">{i.description}</p><p className="mt-1 text-xs text-zinc-500">{i.feedback}</p>
                </div>
              ))}
              <button className="btn-outline w-full" onClick={() => setResult(null)}>Revise and resubmit</button>
            </div>
          )}
        </aside>
        <section className="flex min-w-0 flex-1 flex-col">
          <div className={result ? 'h-1/2 border-b border-zinc-200 dark:border-zinc-800' : 'flex-1'}><Board key={board.id} boardId={board.id} mode="hld" initialElements={board.scene.elements} /></div>
          {result && <div className="relative h-1/2"><div className="label absolute left-3 top-2 z-10 rounded bg-white/90 px-2 py-1 dark:bg-zinc-900/90">An improved architecture</div><Board readOnly initialElements={improved!} /></div>}
        </section>
      </div>
    </div>
  );
}

export function WhatIf() {
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-6 fade-in">
      <h1 className="text-xl font-semibold">What-if simulator</h1>
      <p className="text-sm text-zinc-500">Production never goes to plan. Pick a scenario, describe how your architecture changes, and get graded on the mitigations you name. Problem-specific scenarios are on every HLD result page.</p>
      {whatIfScenarios.map((s) => <div key={s.id}><div className="label mb-1">{s.title}</div><WhatIfCard prompt={s.prompt} scenarioId={s.id} /></div>)}
    </div>
  );
}
