import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { Spinner } from '../App';
import Markdown from '../components/Markdown';
import { incidents, incidentBySlug } from '../../shared/data/incidents';
import { replay, type RunEvent, type RunReport } from '../../shared/incident';
import type { Incident, IncidentSource } from '../../shared/types';

const diffCls = { Easy: '!bg-emerald-100 !text-emerald-700', Medium: '!bg-amber-100 !text-amber-700', Hard: '!bg-red-100 !text-red-700' };
const KIND_LABEL: Record<IncidentSource['kind'], string> = { dashboard: 'Dashboard', logs: 'Logs', deploys: 'Deploys', traces: 'Traces', config: 'Config', runbook: 'Runbook' };

export default function IncidentLab() {
  const [best, setBest] = useState<Record<string, { best: number; runs: number }> | null>(null);
  useEffect(() => { api<{ slug: string; best: number; runs: number }[]>('/incidents/results').then((r) => setBest(Object.fromEntries(r.map((x) => [x.slug, x])))).catch(() => setBest({})); }, []);
  if (!best) return <Spinner />;
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-6 fade-in">
      <div>
        <h1 className="text-xl font-semibold">Incident lab</h1>
        <p className="text-sm text-zinc-500">You are on call and production is broken. Every query and every action costs simulated minutes while customers keep failing. Set the severity, stop the impact, prove the root cause, then write the postmortem.</p>
      </div>
      <ol className="grid gap-3 text-sm sm:grid-cols-4">
        {[['1. Triage', 'Read the page and set a severity.'], ['2. Investigate', 'Open dashboards, logs, deploys and traces. Each costs time.'], ['3. Mitigate', 'Pick the move that stops the impact. Wrong moves make it worse.'], ['4. Explain', 'Name the root cause with evidence and write the postmortem.']].map(([t, d]) => <li key={t} className="card p-3"><div className="font-medium">{t}</div><div className="mt-0.5 text-xs text-zinc-500">{d}</div></li>)}
      </ol>
      <div className="grid gap-3 md:grid-cols-2">
        {incidents.map((i) => (
          <Link key={i.slug} to={`/incidents/${i.slug}`} className="card block p-4 hover:border-indigo-400">
            <div className="flex items-center gap-2"><span className={`badge ${diffCls[i.difficulty]}`}>{i.difficulty}</span><span className="text-xs text-zinc-500">{i.services.slice(0, 3).join(' · ')}</span>
              {best[i.slug] && <span className="ml-auto text-xs text-zinc-500">Best {best[i.slug].best}/100 · {best[i.slug].runs} run{best[i.slug].runs > 1 ? 's' : ''}</span>}</div>
            <div className="mt-2 font-medium">{i.title}</div>
            <p className="mt-1 text-sm text-zinc-500">{i.summary}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}

/** One metric per chart (never two y-scales), 30 one-minute points, a crosshair tooltip and an optional event marker. */
function Sparkline({ s }: { s: NonNullable<IncidentSource['series']>[number] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 560, H = 120, P = { l: 44, r: 8, t: 8, b: 20 };
  const max = Math.max(...s.points), min = Math.min(0, ...s.points), span = max - min || 1;
  const x = (i: number) => P.l + (i * (W - P.l - P.r)) / (s.points.length - 1);
  const y = (v: number) => P.t + (1 - (v - min) / span) * (H - P.t - P.b);
  const fmtV = (v: number) => `${Number.isInteger(v) ? v : v.toFixed(1)}${s.unit ? ` ${s.unit}` : ''}`;
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(s.points.length - 1, Math.round(((px - P.l) / (W - P.l - P.r)) * (s.points.length - 1)))));
  };
  return (
    <figure className="m-0">
      <figcaption className="mb-1 flex justify-between text-xs"><span className="font-medium">{s.name}</span><span className="text-zinc-500">now {fmtV(s.points[s.points.length - 1])}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-none select-none" role="img" aria-label={`${s.name}: last 30 minutes, from ${fmtV(s.points[0])} to ${fmtV(s.points[s.points.length - 1])}, peak ${fmtV(max)}`} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {[max, (max + min) / 2, min].map((v) => <g key={v}><line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} className="stroke-zinc-200 dark:stroke-zinc-800" strokeWidth={1} /><text x={P.l - 6} y={y(v) + 3} textAnchor="end" className="fill-zinc-500 text-[10px]">{Number.isInteger(v) ? v : v.toFixed(1)}</text></g>)}
        <text x={P.l} y={H - 4} className="fill-zinc-500 text-[10px]">−30m</text><text x={W - P.r} y={H - 4} textAnchor="end" className="fill-zinc-500 text-[10px]">now</text>
        {s.markAt !== undefined && <g><line x1={x(s.markAt)} x2={x(s.markAt)} y1={P.t} y2={H - P.b} className="stroke-zinc-400" strokeDasharray="3 3" /><text x={x(s.markAt) + 4} y={P.t + 10} className="fill-zinc-500 text-[10px]">{s.markLabel}</text></g>}
        <polyline fill="none" className="stroke-[#257de0] dark:stroke-[#338ced]" strokeWidth={2} strokeLinejoin="round" points={s.points.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
        {hover !== null && <g><line x1={x(hover)} x2={x(hover)} y1={P.t} y2={H - P.b} className="stroke-zinc-500" strokeWidth={1} /><circle cx={x(hover)} cy={y(s.points[hover])} r={4} className="fill-[#257de0] stroke-white dark:fill-[#338ced] dark:stroke-zinc-900" strokeWidth={2} />
          <g transform={`translate(${Math.min(x(hover) + 8, W - 130)},${P.t})`}><rect width={122} height={34} rx={4} className="fill-white stroke-zinc-200 dark:fill-zinc-900 dark:stroke-zinc-700" /><text x={8} y={14} className="fill-zinc-500 text-[10px]">T−{s.points.length - 1 - hover}m</text><text x={8} y={27} className="fill-zinc-900 text-[11px] font-medium dark:fill-zinc-100">{fmtV(s.points[hover])}</text></g></g>}
      </svg>
      <details className="text-xs text-zinc-500"><summary className="cursor-pointer">Table view</summary><div className="mt-1 flex flex-wrap gap-x-3 font-mono">{s.points.map((v, i) => <span key={i}>T−{s.points.length - 1 - i}m: {v}</span>)}</div></details>
    </figure>
  );
}

function SourceView({ src }: { src: IncidentSource }) {
  return (
    <div className="space-y-4">
      {src.series?.map((s) => <Sparkline key={s.name} s={s} />)}
      {src.lines && <pre className="max-h-96 overflow-auto rounded-md bg-zinc-950 p-3 font-mono text-[12px] leading-relaxed text-zinc-100">{src.lines.map((l, i) => <div key={i} className={/\b(ERROR|FATAL|CRIT)/.test(l) ? 'text-red-300' : /\bWARN/.test(l) ? 'text-amber-200' : ''}>{l}</div>)}</pre>}
    </div>
  );
}

type Phase = 'investigate' | 'rootcause' | 'postmortem' | 'report';

export function IncidentRun() {
  const { slug } = useParams();
  const inc = incidentBySlug.get(slug ?? '');
  if (!inc) return <div className="p-8">Incident not found. <Link className="underline" to="/incidents">Back to the lab</Link></div>;
  return <Run key={inc.slug} inc={inc} />;
}

function Run({ inc }: { inc: Incident }) {
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [view, setView] = useState<string | null>(null);
  const [severity, setSeverity] = useState('');
  const [phase, setPhase] = useState<Phase>('investigate');
  const [rootCause, setRootCause] = useState<number | null>(null);
  const [evidence, setEvidence] = useState<string[]>([]);
  const [postmortem, setPostmortem] = useState('## Summary\n\n## Impact\n\n## Timeline\n\n## Root cause\n\n## What went well\n\n## What went wrong\n\n## Action items\n- ');
  const [report, setReport] = useState<RunReport | null>(null);
  const [err, setErr] = useState('');
  const top = useRef<HTMLDivElement>(null);
  const st = useMemo(() => replay(inc, events), [inc, events]);
  const log = useMemo(() => {
    let m = 0;
    return events.map((e) => {
      const it = e.type === 'open' ? inc.sources.find((s) => s.id === e.id)! : inc.actions.find((a) => a.id === e.id)!;
      m += it.cost;
      return { m, e, text: e.type === 'open' ? `Looked at ${(it as IncidentSource).title}` : (it as Incident['actions'][number]).label, result: e.type === 'action' ? (it as Incident['actions'][number]).result : '' };
    });
  }, [inc, events]);
  const open = (id: string) => { setView(id); if (!st.opened.includes(id)) setEvents((e) => [...e, { type: 'open', id }]); };
  const act = (id: string) => { if (!st.actions.includes(id)) setEvents((e) => [...e, { type: 'action', id }]); };
  const go = (p: Phase) => { setPhase(p); top.current?.scrollIntoView(); };
  const submit = async () => {
    setErr('');
    try { setReport(await api<RunReport>(`/incidents/${inc.slug}/runs`, { body: { events, severity, rootCause: rootCause ?? -1, evidence, postmortem } })); go('report'); }
    catch (e: any) { setErr(e.message); }
  };
  const mitigated = st.mitigatedAt !== null;
  const src = inc.sources.find((s) => s.id === view);

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-6 fade-in" ref={top}>
      <div className="card flex flex-wrap items-center gap-x-6 gap-y-2 p-4">
        <div className="min-w-0 flex-1"><Link to="/incidents" className="text-xs text-zinc-500 hover:underline">← Incident lab</Link><h1 className="text-lg font-semibold">{inc.title}</h1></div>
        <div><div className="label">Clock</div><div className="font-mono text-lg font-semibold">T+{st.minute}m</div></div>
        <div><div className="label">Failed customers</div><div className={`font-mono text-lg font-semibold ${mitigated ? '' : 'text-red-600'}`}>{st.failed.toLocaleString()}</div></div>
        <div><div className="label">Status</div><span className={`badge mt-1 ${mitigated ? '!bg-emerald-100 !text-emerald-700' : '!bg-red-100 !text-red-700'}`}>{mitigated ? `Mitigated at T+${st.mitigatedAt}m` : `${severity || 'Unset'} · investigating`}</span></div>
        <ol className="flex gap-1 text-xs" aria-label="Stages">{(['investigate', 'rootcause', 'postmortem', 'report'] as Phase[]).map((p, i) => <li key={p} className={`rounded px-2 py-1 ${phase === p ? 'bg-indigo-600 text-white' : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800'}`}>{i + 1}. {{ investigate: 'Triage & mitigate', rootcause: 'Root cause', postmortem: 'Postmortem', report: 'Report' }[p]}</li>)}</ol>
      </div>

      {phase === 'investigate' && (
        <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
          <div className="space-y-4">
            <div className="card border-red-300 p-4 dark:border-red-900"><div className="label text-red-600">Page · T+0m</div><div className="mt-1 font-medium">{inc.page.alert}</div><p className="mt-1 text-sm text-zinc-500">{inc.page.impact}</p><div className="mt-2 text-xs text-zinc-500">Services: {inc.services.join(', ')}</div></div>
            <div className="card p-4"><div className="label mb-2">Severity</div>
              <div className="flex gap-2">{['SEV1', 'SEV2', 'SEV3'].map((s) => <button key={s} className={`btn h-8 flex-1 ${severity === s ? 'bg-indigo-600 text-white' : 'btn-outline'}`} aria-pressed={severity === s} onClick={() => setSeverity(s)}>{s}</button>)}</div>
              <p className="mt-2 text-[11px] text-zinc-500">SEV1: broad outage or data loss. SEV2: a significant feature down for many users. SEV3: degraded, small slice of users.</p></div>
            <div className="card p-4"><div className="label mb-2">Actions</div>
              <div className="space-y-1.5">{inc.actions.map((a) => { const done = st.actions.includes(a.id); return <button key={a.id} disabled={done} onClick={() => act(a.id)} className="btn-outline h-auto w-full justify-between py-2 text-left"><span className="flex-1">{a.label}</span><span className="shrink-0 text-[11px] text-zinc-500">{done ? 'done' : `+${a.cost}m`}</span></button>; })}</div></div>
            <div className="card p-4"><div className="label mb-2">Timeline</div>
              {log.length ? <ol className="space-y-2 text-xs">{log.map((l, i) => <li key={i}><span className="font-mono text-zinc-400">T+{l.m}m</span> {l.text}{l.result && <div className="mt-0.5 rounded bg-zinc-50 p-1.5 text-zinc-600 dark:bg-zinc-800/60 dark:text-zinc-300">{l.result}</div>}</li>)}</ol> : <p className="text-xs text-zinc-500">Nothing yet. The clock starts with your first query.</p>}</div>
          </div>
          <div className="space-y-4">
            <div className="card p-3"><div className="label mb-2 px-1">Investigate</div>
              <div className="flex flex-wrap gap-2">{inc.sources.map((s) => { const seen = st.opened.includes(s.id); return <button key={s.id} onClick={() => open(s.id)} className={`btn h-auto flex-col items-start py-1.5 text-left ${view === s.id ? 'bg-indigo-600 text-white' : 'btn-outline'}`}><span className="text-[10px] uppercase tracking-wide opacity-70">{KIND_LABEL[s.kind]}</span><span>{s.title}</span><span className="text-[10px] opacity-70">{seen ? 'opened' : `+${s.cost}m to open`}</span></button>; })}</div></div>
            <div className="card min-h-[300px] p-4">{src ? <><div className="label mb-3">{KIND_LABEL[src.kind]} · {src.title}</div><SourceView src={src} /></> : <p className="text-sm text-zinc-500">Pick a dashboard, log or deploy list above. Look before you act, but every look costs time.</p>}</div>
            <div className="flex items-center justify-end gap-3">
              {!severity && <span className="text-xs text-zinc-500">Set a severity first.</span>}
              <button className="btn-primary" disabled={!severity} onClick={() => go('rootcause')}>{mitigated ? 'Impact stopped: find the root cause →' : 'Stop here and explain the cause →'}</button>
            </div>
          </div>
        </div>
      )}

      {phase === 'rootcause' && (
        <div className="card mx-auto max-w-3xl space-y-4 p-5">
          <div><h2 className="font-semibold">What caused it?</h2><p className="text-sm text-zinc-500">Pick the root cause, then tick the sources that prove it. Citing sources that do not prove it costs points.</p></div>
          <fieldset className="space-y-2"><legend className="label mb-1">Root cause</legend>
            {inc.rootCause.options.map((o, i) => <label key={i} className={`flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 text-sm ${rootCause === i ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40' : 'border-zinc-200 dark:border-zinc-800'}`}><input type="radio" name="rc" className="mt-0.5" checked={rootCause === i} onChange={() => setRootCause(i)} />{o}</label>)}</fieldset>
          <fieldset className="space-y-1.5"><legend className="label mb-1">Evidence (sources you opened)</legend>
            {inc.sources.filter((s) => st.opened.includes(s.id)).map((s) => <label key={s.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={evidence.includes(s.id)} onChange={(e) => setEvidence((v) => (e.target.checked ? [...v, s.id] : v.filter((x) => x !== s.id)))} />{KIND_LABEL[s.kind]}: {s.title}</label>)}
            {!st.opened.length && <p className="text-xs text-zinc-500">You did not open any sources, so you have no evidence to cite.</p>}</fieldset>
          <div className="flex justify-between"><button className="btn-outline" onClick={() => go('investigate')}>← Back</button><button className="btn-primary" disabled={rootCause === null} onClick={() => go('postmortem')}>Write the postmortem →</button></div>
        </div>
      )}

      {phase === 'postmortem' && (
        <div className="card mx-auto max-w-3xl space-y-3 p-5">
          <div><h2 className="font-semibold">Postmortem</h2><p className="text-sm text-zinc-500">Blameless and specific: what happened, the impact in numbers, the timeline, why it happened, and action items that stop it happening again. Your timeline so far: {log.length} steps, impact stopped {mitigated ? `at T+${st.mitigatedAt}m` : 'never'}, {st.failed.toLocaleString()} failed customers.</p></div>
          <textarea className="textarea h-80 font-mono text-[13px]" value={postmortem} onChange={(e) => setPostmortem(e.target.value)} aria-label="Postmortem" />
          {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
          <div className="flex justify-between"><button className="btn-outline" onClick={() => go('rootcause')}>← Back</button><button className="btn-primary" onClick={submit}>Submit and see the report</button></div>
        </div>
      )}

      {phase === 'report' && report && (
        <div className="mx-auto max-w-4xl space-y-4">
          <div className="card flex flex-wrap items-center gap-6 p-5">
            <div><div className="label">Score</div><div className="text-4xl font-semibold">{report.score}<span className="text-lg text-zinc-400">/100</span></div></div>
            <div><div className="label">Time used</div><div className="text-lg font-semibold">{report.minutes} min</div></div>
            <div><div className="label">Failed customers</div><div className="text-lg font-semibold">{report.failed.toLocaleString()}</div></div>
            <div className="ml-auto flex gap-2"><Link className="btn-outline" to="/incidents">All incidents</Link><button className="btn-primary" onClick={() => window.location.reload()}>Play again</button></div>
          </div>
          <div className="card divide-y divide-zinc-100 dark:divide-zinc-800">{report.parts.map((p) => (
            <div key={p.name} className="flex items-center gap-4 p-3 text-sm"><div className="w-28 font-medium">{p.name}</div>
              <div className="h-2 w-32 rounded-full bg-zinc-100 dark:bg-zinc-800" role="img" aria-label={`${p.score} of ${p.max}`}><div className="h-2 rounded-full bg-indigo-500" style={{ width: `${(p.score / p.max) * 100}%` }} /></div>
              <div className="w-14 font-mono text-xs">{p.score}/{p.max}</div><div className="flex-1 text-zinc-500">{p.note}</div></div>))}</div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="card p-4"><div className="label mb-2">Root cause</div><p className="text-sm">{inc.rootCause.explain}</p><div className="label mt-3 mb-1">Decisive evidence</div><ul className="list-disc pl-5 text-sm">{inc.rootCause.evidence.map((id) => <li key={id}>{inc.sources.find((s) => s.id === id)?.title}</li>)}</ul></div>
            <div className="card p-4"><div className="label mb-2">Postmortem key points</div><ul className="space-y-1 text-sm">{report.coveredPoints.map((k) => <li key={k} className="text-emerald-700 dark:text-emerald-400">✓ {k}</li>)}{report.missedPoints.map((k) => <li key={k} className="text-zinc-500">✗ {k}</li>)}</ul></div>
          </div>
          <div className="card p-4"><div className="label mb-2">What each action did</div><ul className="space-y-1.5 text-sm">{inc.actions.map((a) => <li key={a.id}><span className={`badge mr-2 ${a.effect === 'mitigates' ? '!bg-emerald-100 !text-emerald-700' : a.effect === 'worsens' ? '!bg-red-100 !text-red-700' : ''}`}>{a.effect}</span>{a.label} <span className="text-zinc-500">— {a.result}</span></li>)}</ul></div>
          <details className="card p-4" open><summary className="cursor-pointer font-medium">Model postmortem</summary><Markdown text={inc.postmortem.model} className="mt-3" /></details>
        </div>
      )}
    </div>
  );
}
