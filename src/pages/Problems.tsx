import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { problems, problemBySlug } from '../../shared/content';
import type { Graph, Problem } from '../../shared/types';

// Excalidraw is heavy: load it only when the answer tab shows the reference diagram.
const RefDiagram = lazy(async () => {
  const [{ default: Board }, { graphToElements }] = await Promise.all([import('../components/Board'), import('../lib/diagram')]);
  return { default: ({ g }: { g: Graph }) => <Board readOnly initialElements={graphToElements(g)} /> };
});
import { api } from '../api';
import Markdown from '../components/Markdown';
import { Spinner } from '../App';

export function useProblem(slug?: string) {
  const builtIn = slug ? problemBySlug.get(slug) : undefined;
  const [custom, setCustom] = useState<Problem | null | undefined>(builtIn ? null : undefined);
  useEffect(() => {
    if (!builtIn && slug?.startsWith('custom-')) api<Problem[]>('/custom-problems').then((l) => setCustom(l.find((p) => p.slug === slug) ?? null)).catch(() => setCustom(null));
    else if (!builtIn) setCustom(null);
  }, [slug, builtIn]);
  return { problem: builtIn ?? custom ?? undefined, loading: !builtIn && custom === undefined };
}

export function useAttemptsBySlug() {
  const [map, setMap] = useState<Record<string, { best: number | null; count: number }>>({});
  useEffect(() => {
    api<any[]>('/attempts').then((rows) => {
      const m: typeof map = {};
      for (const r of rows) { const x = m[r.problem_slug] ?? { best: null, count: 0 }; x.count++; if (r.score != null) x.best = Math.max(x.best ?? 0, r.score); m[r.problem_slug] = x; }
      setMap(m);
    }).catch(() => {});
  }, []);
  return map;
}

export const DiffBadge = ({ d }: { d: string }) => <span className={`badge ${d === 'Easy' ? '!bg-emerald-50 !text-emerald-700 dark:!bg-emerald-950 dark:!text-emerald-400' : d === 'Hard' ? '!bg-red-50 !text-red-700 dark:!bg-red-950 dark:!text-red-400' : '!bg-amber-50 !text-amber-700 dark:!bg-amber-950 dark:!text-amber-400'}`}>{d}</span>;
export const ScorePill = ({ s }: { s: number | null | undefined }) => s == null ? <span className="text-xs text-zinc-400">—</span> : <span className={`text-xs font-semibold tabular-nums ${s >= 70 ? 'text-emerald-600' : s >= 45 ? 'text-amber-600' : 'text-red-600'}`}>{s}</span>;

export default function Problems() {
  const [params, setParams] = useSearchParams();
  const kind = (params.get('kind') ?? 'LLD').toUpperCase();
  const [q, setQ] = useState('');
  const [diff, setDiff] = useState('');
  const [tag, setTag] = useState('');
  const [company, setCompany] = useState(params.get('company') ?? '');
  const [custom, setCustom] = useState<Problem[]>([]);
  const status = useAttemptsBySlug();
  useEffect(() => { api<Problem[]>('/custom-problems').then(setCustom).catch(() => {}); }, []);
  const list = useMemo(() => [...problems, ...custom].filter((p) => p.kind === kind && (!diff || p.difficulty === diff) && (!tag || p.tags.includes(tag)) && (!company || p.companies.includes(company)) && (!q || `${p.title} ${p.summary} ${p.companies.join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [kind, diff, tag, company, q, custom]);
  const tags = [...new Set(problems.filter((p) => p.kind === kind).flatMap((p) => p.tags))].sort();
  const companies = [...new Set([...problems, ...custom].filter((p) => p.kind === kind).flatMap((p) => p.companies))].sort((a, b) => a.localeCompare(b));
  return (
    <div className="mx-auto max-w-5xl p-6 fade-in">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{kind === 'LLD' ? 'Low-level design' : 'High-level design'}</h1>
          <p className="text-sm text-zinc-500">{kind === 'LLD' ? 'Classes, relationships, patterns and working code.' : 'Distributed architectures, capacity, and trade-offs.'}</p>
        </div>
        <div className="flex rounded-md border border-zinc-200 p-0.5 dark:border-zinc-800">
          {['LLD', 'HLD'].map((k) => <button key={k} className={`btn h-7 ${k === kind ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900' : 'text-zinc-500'}`} onClick={() => setParams({ kind: k })}>{k}</button>)}
        </div>
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="Search problems or companies" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input w-36" value={diff} onChange={(e) => setDiff(e.target.value)}><option value="">All levels</option><option>Easy</option><option>Medium</option><option>Hard</option></select>
        <select className="input w-44" value={tag} onChange={(e) => setTag(e.target.value)}><option value="">All topics</option>{tags.map((t) => <option key={t}>{t}</option>)}</select>
        <select className="input w-44" value={company} onChange={(e) => setCompany(e.target.value)} aria-label="Company"><option value="">All companies</option>{companies.map((c) => <option key={c}>{c}</option>)}</select>
      </div>
      <div className="card divide-y divide-zinc-100 dark:divide-zinc-800">
        {list.map((p) => (
          <Link key={p.slug} to={`/problems/${p.slug}`} className="flex items-center gap-4 px-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
            <span className={`h-2 w-2 shrink-0 rounded-full ${status[p.slug]?.best != null && status[p.slug].best! >= 50 ? 'bg-emerald-500' : status[p.slug] ? 'bg-amber-400' : 'bg-zinc-200 dark:bg-zinc-700'}`} title={status[p.slug] ? 'Attempted' : 'Not attempted'} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 font-medium">{p.title} {p.slug.startsWith('custom-') && <span className="badge">mine</span>}</div>
              <div className="truncate text-xs text-zinc-500">{p.summary}</div>
              {!!p.companies.length && <div className="truncate text-xs text-zinc-400">Asked at {p.companies.join(', ')}</div>}
            </div>
            <DiffBadge d={p.difficulty} />
            <div className="w-8 text-right"><ScorePill s={status[p.slug]?.best} /></div>
          </Link>
        ))}
        {!list.length && <div className="p-8 text-center text-sm text-zinc-500">No problems match these filters.</div>}
      </div>
    </div>
  );
}

export function StartButtons({ p }: { p: Problem }) {
  const nav = useNavigate();
  const [mins, setMins] = useState(45);
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <button className="card p-4 text-left hover:border-indigo-400" onClick={() => nav(`/practice/${p.slug}?mode=guided`)}>
        <div className="font-medium">Guided practice</div><div className="mt-1 text-xs text-zinc-500">Progressive hints, clarifications and entity guidance. Reference available any time.</div>
      </button>
      <button className="card p-4 text-left hover:border-indigo-400" onClick={() => nav(`/practice/${p.slug}?mode=independent`)}>
        <div className="font-medium">Independent practice</div><div className="mt-1 text-xs text-zinc-500">Blank canvas, no hints. Reference unlocks after you submit.</div>
      </button>
      <div className="card p-4">
        <div className="font-medium">Interview simulation</div><div className="mt-1 text-xs text-zinc-500">Countdown, AI interviewer, no hints.</div>
        <div className="mt-2 flex gap-2">
          <select className="input h-8 w-24" value={mins} onChange={(e) => setMins(+e.target.value)}>{[30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}</select>
          <button className="btn-primary" onClick={() => nav(`/practice/${p.slug}?mode=interview&minutes=${mins}`)}>Start</button>
        </div>
      </div>
    </div>
  );
}

export function ProblemDetail() {
  const { slug } = useParams();
  const { problem: p, loading } = useProblem(slug);
  const [tab, setTab] = useState<'overview' | 'deep'>('overview');
  const [revealed, setRevealed] = useState(false);
  const status = useAttemptsBySlug();
  if (loading) return <Spinner />;
  if (!p) return <div className="p-8">Problem not found. <Link className="text-indigo-600" to="/problems">Back</Link></div>;
  const submitted = (status[p.slug]?.count ?? 0) > 0 && status[p.slug].best != null;
  const isCustom = p.slug.startsWith('custom-');
  return (
    <div className="mx-auto max-w-4xl p-6 fade-in">
      <Link to={`/problems?kind=${p.kind}`} className="text-xs text-zinc-500 hover:underline">← {p.kind} problems</Link>
      <div className="mt-2 flex flex-wrap items-center gap-2"><h1 className="text-2xl font-semibold">{p.title}</h1><DiffBadge d={p.difficulty} />{p.tags.map((t) => <span key={t} className="badge">{t}</span>)}</div>
      <p className="mt-1 text-sm text-zinc-500">{p.summary}</p>
      {!!p.companies.length && <div className="mt-2 flex flex-wrap items-center gap-1.5"><span className="label">Asked at</span>{p.companies.map((c) => <Link key={c} to={`/problems?kind=${p.kind}&company=${encodeURIComponent(c)}`} className="badge hover:underline">{c}</Link>)}</div>}
      <div className="mt-5"><StartButtons p={p} /></div>
      <div className="mt-6 flex border-b border-zinc-200 dark:border-zinc-800">
        <button className={`tab ${tab === 'overview' ? 'tab-active' : ''}`} onClick={() => setTab('overview')}>Requirements</button>
        {!!p.sections.length && <button className={`tab ${tab === 'deep' ? 'tab-active' : ''}`} onClick={() => setTab('deep')}>Answer</button>}
      </div>
      {tab === 'overview' ? <Requirements p={p} /> : (
        !revealed && !submitted ? (
          <div className="card mt-4 p-6 text-center">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">This tab has the full model answer: reference design{p.code ? ', reference code' : ''} and a section-by-section walkthrough. Try the problem yourself first — you'll learn far more from comparing.</p>
            <button className="btn-outline mt-3" onClick={() => setRevealed(true)}>Show it anyway</button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {!!p.reference.nodes.length && <div className="card overflow-hidden"><div className="label flex justify-between border-b border-zinc-200 px-3 py-2 dark:border-zinc-800"><span>Reference {p.kind === 'LLD' ? 'class diagram' : 'architecture'}</span><span className="normal-case tracking-normal">Drag to pan · Ctrl/⌘ + scroll to zoom</span></div><div className="h-[480px]"><Suspense fallback={<Spinner />}><RefDiagram g={p.reference} /></Suspense></div></div>}
            {p.code && <details className="card p-4"><summary className="cursor-pointer font-medium">Reference code (Python)</summary><pre className="mt-2 max-h-[600px] overflow-auto rounded-md bg-zinc-50 p-3 text-xs dark:bg-zinc-900"><code>{p.code.python.solution}</code></pre></details>}
            {p.sections.map((s) => <details key={s.title} className="card group p-4" open={s.title === p.sections[0].title}><summary className="cursor-pointer font-medium">{s.title}</summary><Markdown text={s.body} className="mt-2" /></details>)}
          </div>
        )
      )}
      {isCustom && <p className="mt-4 text-xs text-zinc-500">This is one of your own questions. Edit it under My questions.</p>}
    </div>
  );
}

export function Requirements({ p, showQuestions = true }: { p: Problem; showQuestions?: boolean }) {
  const isCustom = p.slug.startsWith('custom-');
  return (
    <div className="mt-4 space-y-5">
      {isCustom ? <p className="whitespace-pre-wrap text-sm">{p.statement}</p> : <Markdown text={p.statement} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <div><div className="label mb-1">Functional</div><ul className="list-disc space-y-1 pl-5 text-sm">{p.functional.map((f) => <li key={f}>{f}</li>)}</ul></div>
        <div><div className="label mb-1">Non-functional</div><ul className="list-disc space-y-1 pl-5 text-sm">{p.nonFunctional.map((f) => <li key={f}>{f}</li>)}</ul></div>
      </div>
      {showQuestions && !!p.clarifyingQuestions.length && (
        <div>
          <div className="label mb-1">Clarifying questions to ask</div>
          <ul className="space-y-1 text-sm">{p.clarifyingQuestions.map((c) => <li key={c.q}><details><summary className="cursor-pointer">{c.q}</summary><p className="pl-4 text-zinc-500">{c.a}</p></details></li>)}</ul>
        </div>
      )}
    </div>
  );
}

export function InterviewSetup() {
  const nav = useNavigate();
  const [kind, setKind] = useState<'LLD' | 'HLD'>('LLD');
  const [diff, setDiff] = useState('Any');
  const [mins, setMins] = useState(45);
  const [slug, setSlug] = useState('random');
  const pool = problems.filter((p) => p.kind === kind && (diff === 'Any' || p.difficulty === diff));
  const start = () => {
    const pick = slug === 'random' ? pool[Math.floor(Math.random() * pool.length)] : problemBySlug.get(slug);
    if (pick) nav(`/practice/${pick.slug}?mode=interview&minutes=${mins}`);
  };
  return (
    <div className="mx-auto max-w-xl p-6 fade-in">
      <h1 className="text-xl font-semibold">Timed interview</h1>
      <p className="text-sm text-zinc-500">A full-screen workspace with a countdown and an interviewer. No hints. You get a scored evaluation at the end.</p>
      <div className="card mt-5 space-y-4 p-5">
        <div><div className="label mb-1">Interview type</div>
          <div className="flex gap-2">{(['LLD', 'HLD'] as const).map((k) => <button key={k} className={k === kind ? 'btn-primary' : 'btn-outline'} onClick={() => { setKind(k); setSlug('random'); }}>{k === 'LLD' ? 'Low-level design' : 'High-level design'}</button>)}</div></div>
        <div><div className="label mb-1">Difficulty</div>
          <div className="flex gap-2">{['Any', 'Easy', 'Medium', 'Hard'].map((d) => <button key={d} className={d === diff ? 'btn-primary' : 'btn-outline'} onClick={() => { setDiff(d); setSlug('random'); }}>{d}</button>)}</div></div>
        <div><div className="label mb-1">Duration</div>
          <div className="flex gap-2">{[30, 45, 60, 90].map((m) => <button key={m} className={m === mins ? 'btn-primary' : 'btn-outline'} onClick={() => setMins(m)}>{m} min</button>)}</div></div>
        <div><div className="label mb-1">Question</div>
          <select className="input" value={slug} onChange={(e) => setSlug(e.target.value)}>
            <option value="random">Random question ({pool.length} available)</option>
            {pool.map((p) => <option key={p.slug} value={p.slug}>{p.title} · {p.difficulty}</option>)}
          </select></div>
        <button className="btn-primary h-10 w-full" disabled={!pool.length} onClick={start}>Start interview</button>
      </div>
    </div>
  );
}
