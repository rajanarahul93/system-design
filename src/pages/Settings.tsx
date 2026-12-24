import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDuration } from '../api';
import { useApp, Spinner, type User } from '../App';
import { problemBySlug } from '../../shared/content';
import { ScorePill, DiffBadge } from './Problems';
import type { Problem } from '../../shared/types';

export default function Settings() {
  const { user, setUser, theme, toggleTheme } = useApp();
  const [name, setName] = useState(user!.name);
  const [target, setTarget] = useState(user!.settings.weeklyTarget ?? 5);
  const [pw, setPw] = useState({ current: '', next: '' });
  const [comp, setComp] = useState({ name: '', description: '' });
  const [msg, setMsg] = useState('');
  const [status, setStatus] = useState<any>(null);
  useEffect(() => { api('/ai/status').then(setStatus); }, []);
  const save = async (body: any, note = 'Saved') => { try { setUser(await api<User>('/me', { method: 'PUT', body })); setMsg(note); } catch (e: any) { setMsg(e.message); } };
  const components = user!.settings.customComponents ?? [];
  return (
    <div className="mx-auto max-w-2xl space-y-5 p-6 fade-in">
      <h1 className="text-xl font-semibold">Settings</h1>
      {msg && <p role="status" className="text-sm text-emerald-600">{msg}</p>}
      <section className="card space-y-3 p-5">
        <div className="label">Profile</div>
        <div className="text-sm text-zinc-500">{user!.email}</div>
        <div className="flex gap-2"><input className="input" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" /><button className="btn-outline" onClick={() => save({ name })}>Save</button></div>
      </section>
      <section className="card space-y-3 p-5">
        <div className="label">Practice</div>
        <label className="flex items-center justify-between text-sm">Weekly goal (sessions)<input type="number" min={1} max={50} className="input w-24" value={target} onChange={(e) => setTarget(+e.target.value)} onBlur={() => save({ settings: { weeklyTarget: target } })} /></label>
        <label className="flex items-center justify-between text-sm">Theme<button className="btn-outline" onClick={toggleTheme}>{theme === 'dark' ? 'Dark' : 'Light'}</button></label>
      </section>
      <section className="card space-y-3 p-5">
        <div className="label">Custom whiteboard components</div>
        <p className="text-xs text-zinc-500">Appear at the top of the component library on every board.</p>
        {components.map((c, i) => <div key={i} className="flex items-center justify-between text-sm"><span><b>{c.name}</b> <span className="text-zinc-500">{c.description}</span></span><button className="btn-ghost h-7 text-xs text-red-600" onClick={() => save({ settings: { customComponents: components.filter((_, j) => j !== i) } }, 'Removed')}>Remove</button></div>)}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (comp.name.trim()) { save({ settings: { customComponents: [...components, { name: comp.name.trim().slice(0, 40), description: comp.description.trim().slice(0, 80) }] } }, 'Component added'); setComp({ name: '', description: '' }); } }}>
          <input className="input" placeholder="Name, e.g. Feature Store" value={comp.name} onChange={(e) => setComp({ ...comp, name: e.target.value })} />
          <input className="input" placeholder="Description (optional)" value={comp.description} onChange={(e) => setComp({ ...comp, description: e.target.value })} />
          <button className="btn-outline">Add</button>
        </form>
      </section>
      <section className="card space-y-3 p-5">
        <div className="label">Password</div>
        <form className="flex flex-wrap gap-2" onSubmit={async (e: FormEvent) => { e.preventDefault(); try { await api('/me/password', { method: 'PUT', body: pw }); setMsg('Password changed. Other sessions were signed out.'); setPw({ current: '', next: '' }); } catch (err: any) { setMsg(err.message); } }}>
          <input className="input w-48" type="password" autoComplete="current-password" placeholder="Current" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          <input className="input w-48" type="password" autoComplete="new-password" minLength={8} placeholder="New (8+ chars)" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          <button className="btn-outline">Change</button>
        </form>
      </section>
      {status && <section className="card space-y-1 p-5 text-sm">
        <div className="label mb-1">Services</div>
        <div>AI interviewer & evaluator: {status.enabled ? (status.provider === 'openai' ? 'OpenAI' : 'Claude') : 'offline rubric mode'}</div>
        <div>Java / C++ sandbox: {status.sandbox ? 'running (Docker)' : 'off — start Docker Desktop to run Java/C++'}</div>
      </section>}
    </div>
  );
}

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
export function MyProblems() {
  const [list, setList] = useState<Problem[] | null>(null);
  const blank = { title: '', kind: 'LLD', difficulty: 'Medium', summary: '', statement: '', functional: '', nonFunctional: '', hints: '', followUps: '', keywords: '', companies: '', answer: '' };
  const [f, setF] = useState(blank);
  const [editing, setEditing] = useState<string | null>(null); // slug being edited
  const [err, setErr] = useState('');
  const edit = (p: Problem) => { setEditing(p.slug); setF({ title: p.title, kind: p.kind, difficulty: p.difficulty, summary: p.summary, statement: p.statement, functional: p.functional.join('\n'), nonFunctional: p.nonFunctional.join('\n'), hints: p.hints.join('\n'), followUps: p.followUps.join('\n'), keywords: (p.rubric[0]?.keywords ?? []).join(', '), companies: p.companies.join(', '), answer: p.sections[0]?.body ?? '' }); };
  useEffect(() => { api('/custom-problems').then(setList); }, []);
  const create = async (e: FormEvent) => {
    e.preventDefault(); setErr('');
    try {
      const commas = (v: string) => v.split(',').map((k) => k.trim()).filter(Boolean);
      const body = { ...f, functional: lines(f.functional), nonFunctional: lines(f.nonFunctional), hints: lines(f.hints), followUps: lines(f.followUps), keywords: commas(f.keywords), companies: commas(f.companies) };
      const p = await api<Problem>(editing ? `/custom-problems/${editing.slice(7)}` : '/custom-problems', { method: editing ? 'PUT' : 'POST', body });
      setList(editing ? (list ?? []).map((x) => x.slug === editing ? p : x) : [p, ...(list ?? [])]);
      setEditing(null); setF({ ...blank, kind: f.kind, difficulty: f.difficulty });
    } catch (e: any) { setErr(e.message); }
  };
  if (!list) return <Spinner />;
  const ta = (k: keyof typeof f, label: string, ph: string, h = 'h-20') => <label className="block space-y-1"><span className="text-sm font-medium">{label}</span><textarea className={`textarea ${h} text-sm`} placeholder={ph} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>;
  return (
    <div className="mx-auto max-w-5xl gap-6 p-6 fade-in lg:grid lg:grid-cols-5">
      <div className="lg:col-span-2">
        <h1 className="text-xl font-semibold">My questions</h1>
        <p className="text-sm text-zinc-500">Questions you've written, e.g. from a real interview. Practise them with the same workspace, timer and interviewer.</p>
        <div className="card mt-4 divide-y divide-zinc-100 dark:divide-zinc-800">
          {list.map((p) => <div key={p.slug} className="flex items-center gap-2 px-3 py-2"><Link to={`/problems/${p.slug}`} className="min-w-0 flex-1 truncate text-sm font-medium hover:text-indigo-600">{p.title}</Link><span className="badge">{p.kind}</span><DiffBadge d={p.difficulty} /><button className="btn-ghost h-7 text-xs" onClick={() => edit(p)}>Edit</button><button className="btn-ghost h-7 text-xs text-red-600" onClick={async () => { if (confirm(`Delete "${p.title}"?`)) { await api(`/custom-problems/${p.slug.slice(7)}`, { method: 'DELETE' }); setList(list.filter((x) => x.slug !== p.slug)); } }}>Delete</button></div>)}
          {!list.length && <p className="p-4 text-sm text-zinc-500">None yet.</p>}
        </div>
      </div>
      <form onSubmit={create} className="card mt-6 space-y-3 p-5 lg:col-span-3 lg:mt-0">
        <div className="flex items-center justify-between"><div className="label">{editing ? 'Edit question' : 'New question'}</div>{editing && <button type="button" className="btn-ghost h-7 text-xs" onClick={() => { setEditing(null); setF(blank); }}>Cancel</button>}</div>
        <input className="input" required placeholder="Title, e.g. Design a Vending Machine" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <div className="flex gap-2">
          <select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="LLD">LLD</option><option value="HLD">HLD</option></select>
          <select className="input" value={f.difficulty} onChange={(e) => setF({ ...f, difficulty: e.target.value })}><option>Easy</option><option>Medium</option><option>Hard</option></select>
        </div>
        <input className="input" placeholder="One-line summary" value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} />
        <input className="input" placeholder="Companies that asked it, comma-separated: Google, Amazon" value={f.companies} onChange={(e) => setF({ ...f, companies: e.target.value })} />
        {ta('statement', 'Problem statement', 'What the interviewer asked…', 'h-28')}
        <div className="grid gap-3 sm:grid-cols-2">{ta('functional', 'Functional requirements', 'One per line')}{ta('nonFunctional', 'Non-functional', 'One per line')}</div>
        <div className="grid gap-3 sm:grid-cols-2">{ta('hints', 'Hints (guided mode)', 'One per line')}{ta('followUps', 'Interviewer follow-ups', 'One per line')}</div>
        <label className="block space-y-1"><span className="text-sm font-medium">Grading keywords</span><input className="input" placeholder="state pattern, inventory, payment, refund" value={f.keywords} onChange={(e) => setF({ ...f, keywords: e.target.value })} /><span className="text-xs text-zinc-500">Comma-separated ideas a good answer mentions; used by the offline evaluator.</span></label>
        {ta('answer', 'Your answer (markdown)', 'Your model answer or notes from the interview. Shown on the Answer tab after you try the question.', 'h-40')}
        {err && <p className="text-sm text-red-600">{err}</p>}
        <button className="btn-primary">{editing ? 'Save changes' : 'Save question'}</button>
      </form>
    </div>
  );
}

export function History() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [filter, setFilter] = useState('');
  useEffect(() => { api('/attempts').then(setRows); }, []);
  if (!rows) return <Spinner />;
  const shown = rows.filter((r) => !filter || r.mode === filter);
  return (
    <div className="mx-auto max-w-5xl p-6 fade-in">
      <div className="flex items-end justify-between"><div><h1 className="text-xl font-semibold">History</h1><p className="text-sm text-zinc-500">Every practice session and interview.</p></div>
        <select className="input w-44" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">All modes</option><option value="interview">Interviews</option><option value="independent">Independent</option><option value="guided">Guided</option><option value="challenge">Challenges</option></select></div>
      <div className="card mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-zinc-200 text-left text-xs text-zinc-500 dark:border-zinc-800"><th className="px-4 py-2 font-medium">Problem</th><th className="font-medium">Mode</th><th className="font-medium">Date</th><th className="font-medium">Time</th><th className="font-medium">Hints</th><th className="pr-4 text-right font-medium">Score</th></tr></thead>
          <tbody>{shown.map((r) => (
            <tr key={r.id} className="border-b border-zinc-100 last:border-0 dark:border-zinc-800">
              <td className="px-4 py-2">{r.submitted_at && !r.problem_slug.startsWith('challenge:') ? <Link className="hover:text-indigo-600" to={`/attempts/${r.id}`}>{problemBySlug.get(r.problem_slug)?.title ?? r.problem_slug}</Link> : <span>{problemBySlug.get(r.problem_slug)?.title ?? r.problem_slug.replace('challenge:', 'Fix: ')}</span>}</td>
              <td className="capitalize text-zinc-500">{r.mode}{r.time_limit_sec ? ` · ${r.time_limit_sec / 60}m` : ''}</td>
              <td className="text-zinc-500">{new Date(r.started_at).toLocaleDateString()}</td>
              <td className="tabular-nums text-zinc-500">{r.submitted_at ? fmtDuration(r.duration_sec) : 'in progress'}</td>
              <td className="tabular-nums text-zinc-500">{r.hints_used}</td>
              <td className="pr-4 text-right"><ScorePill s={r.score} /></td>
            </tr>))}</tbody>
        </table>
        {!shown.length && <p className="p-6 text-center text-sm text-zinc-500">No sessions yet.</p>}
      </div>
    </div>
  );
}
