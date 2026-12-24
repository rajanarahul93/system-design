import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DiffEditor } from '@monaco-editor/react';
import { api, fmtDuration } from '../api';
import { useApp, Spinner } from '../App';
import Board from '../components/Board';
import { useProblem, StartButtons } from './Problems';
import { graphToElements } from '../lib/diagram';
import { problemBySlug } from '../../shared/content';

const Bar = ({ v, max = 10 }: { v: number; max?: number }) => (
  <div className="h-1.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800"><div className={`h-1.5 rounded-full ${v / max >= 0.7 ? 'bg-emerald-500' : v / max >= 0.45 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${Math.max(2, (v / max) * 100)}%` }} /></div>
);
const List = ({ title, items, tone = '' }: { title: string; items?: string[]; tone?: string }) => !items?.length ? null : (
  <div className="card p-4"><div className={`label mb-2 ${tone}`}>{title}</div><ul className="list-disc space-y-1 pl-5 text-sm">{items.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
);

export default function Result() {
  const { id } = useParams();
  const [a, setA] = useState<any>(null);
  const [tab, setTab] = useState<'feedback' | 'compare' | 'code' | 'whatif'>('feedback');
  useEffect(() => { api(`/attempts/${id}`).then(setA); }, [id]);
  const { problem: p } = useProblem(a?.problem_slug);
  if (!a || !p) return <Spinner />;
  const ev = a.evaluation;
  if (!ev) return <div className="p-8">This attempt hasn't been submitted. <Link className="text-indigo-600" to={`/practice/${p.slug}?mode=${a.mode}`}>Continue it</Link></div>;
  const next = problemBySlug.get(ev.nextProblem);
  return (
    <div className="mx-auto max-w-6xl p-6 fade-in">
      <Link to={`/problems/${p.slug}`} className="text-xs text-zinc-500 hover:underline">← {p.title}</Link>
      <div className="mt-2 flex flex-wrap items-center gap-6">
        <div className={`flex h-20 w-20 items-center justify-center rounded-full border-4 text-2xl font-semibold tabular-nums ${ev.overall >= 70 ? 'border-emerald-500' : ev.overall >= 45 ? 'border-amber-500' : 'border-red-500'}`}>{Math.round(ev.overall)}</div>
        <div>
          <h1 className="text-xl font-semibold">{p.title} — {a.mode === 'interview' ? 'interview' : `${a.mode} practice`}</h1>
          <p className="text-sm text-zinc-500">Time {fmtDuration(a.duration_sec)}{a.time_limit_sec ? ` of ${a.time_limit_sec / 60} min` : ''} · {a.hints_used} hints · graded by {ev.source === 'ai' ? 'AI evaluator' : 'offline rubric evaluator'}</p>
        </div>
        <div className="ml-auto flex gap-2">
          {a.board_id && <Link className="btn-outline" to={`/replay/${a.board_id}`}>▶ Replay design</Link>}
          <Link className="btn-outline" to={`/practice/${p.slug}?mode=${a.mode}`}>Try again</Link>
        </div>
      </div>
      <div className="mt-6 flex border-b border-zinc-200 dark:border-zinc-800">
        {[['feedback', 'Feedback'], ['compare', 'Compare with reference'], ...(p.code ? [['code', 'Compare code']] : []), ['whatif', 'What-if scenarios']].map(([k, l]) => <button key={k} className={`tab ${tab === k ? 'tab-active' : ''}`} onClick={() => setTab(k as any)}>{l}</button>)}
      </div>
      {tab === 'feedback' && (
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <div className="card p-4 lg:col-span-1">
            <div className="label mb-3">Scores by dimension</div>
            <div className="space-y-3">{ev.dimensions.map((d: any) => (
              <div key={d.name}><div className="mb-1 flex justify-between text-sm"><span>{d.name}</span><span className="tabular-nums text-zinc-500">{d.score}/10</span></div><Bar v={d.score} /><p className="mt-1 text-xs text-zinc-500">{d.comment}</p></div>
            ))}</div>
          </div>
          <div className="space-y-4 lg:col-span-2">
            <div className="grid gap-4 sm:grid-cols-2"><List title="Strengths" items={ev.strengths} tone="!text-emerald-600" /><List title="Weaknesses" items={ev.weaknesses} tone="!text-red-600" /></div>
            <List title="Missing components" items={ev.missing} />
            <List title="How to improve" items={ev.suggestions} />
            <List title="Follow-up questions to prepare" items={ev.followUps} />
            {next && <div className="card flex items-center justify-between p-4"><div><div className="label">Suggested next problem</div><div className="font-medium">{next.title}</div><div className="text-xs text-zinc-500">{next.summary}</div></div><Link className="btn-primary" to={`/problems/${next.slug}`}>Open</Link></div>}
            {!!a.transcript?.length && <details className="card p-4"><summary className="label cursor-pointer">Interview transcript ({a.transcript.length} messages)</summary><div className="mt-2 space-y-2 text-sm">{a.transcript.map((m: any, i: number) => <p key={i}><b>{m.role === 'assistant' ? 'Interviewer' : 'You'}:</b> {m.content}</p>)}</div></details>}
          </div>
        </div>
      )}
      {tab === 'compare' && <Compare a={a} p={p} ev={ev} />}
      {tab === 'code' && <CodeCompare p={p} />}
      {tab === 'whatif' && <WhatIfList p={p} />}
    </div>
  );
}

function Compare({ a, p, ev }: { a: any; p: any; ev: any }) {
  const [board, setBoard] = useState<any>(null);
  useEffect(() => { if (a.board_id) api(`/boards/${a.board_id}`).then(setBoard).catch(() => setBoard({ scene: { elements: [] } })); else setBoard({ scene: { elements: [] } }); }, [a.board_id]);
  const missing = new Set<string>(ev.comparison?.missingComponents ?? []);
  const refEls = useMemo(() => graphToElements(p.reference, { highlight: new Set(p.reference.nodes.filter((n: any) => missing.has(n.label.split('\n')[0].replace(/\(.*\)/, '').trim())).map((n: any) => n.id)) }), [p]);
  const c = ev.comparison ?? {};
  return (
    <div className="mt-4 space-y-4">
      <div className="grid h-[480px] gap-3 lg:grid-cols-2">
        <div className="card flex flex-col overflow-hidden"><div className="label border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">Your design</div><div className="min-h-0 flex-1">{board && <Board readOnly initialElements={board.scene.elements} />}</div></div>
        <div className="card flex flex-col overflow-hidden"><div className="label border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">Reference design <span className="normal-case text-red-500">· dashed red = missing from yours</span></div><div className="min-h-0 flex-1"><Board readOnly initialElements={refEls} /></div></div>
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <List title="Missing components" items={c.missingComponents} />
        <List title="Missing or incorrect relationships" items={c.incorrectRelationships} />
        <List title="Unnecessary complexity" items={c.unnecessary} />
        <List title="Scalability limitations" items={c.scalabilityLimits} />
        <List title="Alternative approaches" items={c.alternatives} />
      </div>
    </div>
  );
}

function CodeCompare({ p }: { p: any }) {
  const { theme } = useApp();
  const [mine, setMine] = useState<string | null>(null);
  useEffect(() => { api(`/code/${p.slug}`).then((c) => setMine(c.python ?? p.code.python.starter)); }, [p.slug]);
  if (mine === null) return <Spinner />;
  return (
    <div className="card mt-4 h-[560px] overflow-hidden">
      <div className="flex justify-between border-b border-zinc-200 px-3 py-2 text-xs text-zinc-500 dark:border-zinc-800"><span>Your Python implementation</span><span>Reference implementation</span></div>
      <DiffEditor original={mine} modified={p.code.python.solution} language="python" theme={theme === 'dark' ? 'vs-dark' : 'light'} options={{ readOnly: true, renderSideBySide: true, minimap: { enabled: false }, fontSize: 12 }} />
    </div>
  );
}

export function WhatIfList({ p }: { p: any }) {
  const scenarios: string[] = p.whatIf?.length ? p.whatIf : p.followUps.slice(0, 4);
  return (
    <div className="mt-4 space-y-3">
      <p className="text-sm text-zinc-500">Your design is done. Now something goes wrong. Explain how you'd change the architecture.</p>
      {scenarios.map((s) => <WhatIfCard key={s} prompt={s} slug={p.slug} />)}
      <StartButtons p={p} />
    </div>
  );
}

export function WhatIfCard({ prompt, scenarioId, slug }: { prompt: string; scenarioId?: string; slug?: string }) {
  const [answer, setAnswer] = useState('');
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="card p-4">
      <div className="font-medium">{prompt}</div>
      <textarea className="textarea mt-2 h-24 text-sm" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="What changes? Which components? What trade-off are you accepting?" />
      <div className="mt-2 flex items-center gap-3">
        <button className="btn-primary" disabled={busy || answer.trim().length < 10} onClick={async () => { setBusy(true); try { setRes(await api('/whatif', { body: scenarioId ? { scenarioId, answer } : { prompt, answer, slug } })); } finally { setBusy(false); } }}>{busy ? 'Grading…' : 'Get feedback'}</button>
        {res && <span className="text-sm"><b className="tabular-nums">{res.score}/10</b> — {res.feedback}</span>}
      </div>
    </div>
  );
}
