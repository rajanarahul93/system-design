import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, timeAgo } from '../api';
import { useApp, Spinner, Logo } from '../App';
import Board from '../components/Board';
import { CANVAS_MODES } from '../lib/diagram';
import { problemBySlug } from '../../shared/content';

export default function Boards() {
  const [boards, setBoards] = useState<any[] | null>(null);
  const nav = useNavigate();
  useEffect(() => { api('/boards').then(setBoards); }, []);
  const create = async (mode: string) => { const b = await api('/boards', { body: { title: `${CANVAS_MODES[mode as keyof typeof CANVAS_MODES].label}`, mode } }); nav(`/boards/${b.id}`); };
  if (!boards) return <Spinner />;
  return (
    <div className="mx-auto max-w-5xl p-6 fade-in">
      <h1 className="text-xl font-semibold">My boards</h1>
      <p className="text-sm text-zinc-500">Every whiteboard you've drawn, across problems. Start a blank one in any canvas mode.</p>
      <div className="mt-4 flex flex-wrap gap-2">{Object.entries(CANVAS_MODES).map(([k, v]) => <button key={k} className="btn-outline" onClick={() => create(k)}>+ {v.label}</button>)}</div>
      <div className="card mt-5 divide-y divide-zinc-100 dark:divide-zinc-800">
        {boards.map((b) => (
          <div key={b.id} className="flex items-center gap-3 px-4 py-2.5">
            <Link to={`/boards/${b.id}`} className="min-w-0 flex-1 hover:text-indigo-600"><div className="truncate text-sm font-medium">{b.title}</div><div className="text-xs text-zinc-500">{b.problem_slug ? problemBySlug.get(b.problem_slug)?.title ?? b.problem_slug : 'Free board'} · {CANVAS_MODES[b.mode as keyof typeof CANVAS_MODES]?.label ?? b.mode}</div></Link>
            {b.share_token && <span className="badge">{b.is_public ? 'public' : 'shared'}</span>}
            <span className="text-xs text-zinc-400">{timeAgo(b.updated_at)}</span>
            <Link className="btn-ghost h-7 text-xs" to={`/replay/${b.id}`}>Replay</Link>
            <button className="btn-ghost h-7 text-xs text-red-600" onClick={async () => { if (confirm(`Delete "${b.title}"? This cannot be undone.`)) { await api(`/boards/${b.id}`, { method: 'DELETE' }); setBoards(boards.filter((x) => x.id !== b.id)); } }}>Delete</button>
          </div>
        ))}
        {!boards.length && <div className="p-8 text-center text-sm text-zinc-500">No boards yet.</div>}
      </div>
    </div>
  );
}

function ShareDialog({ board, onClose, onChange }: { board: any; onClose: () => void; onChange: (b: any) => void }) {
  const [isPublic, setPublic] = useState(!!board.is_public), [collab, setCollab] = useState(!!board.collab);
  const link = board.share_token ? `${location.origin}/s/${board.share_token}` : '';
  const save = async (p = isPublic, c = collab) => { const r = await api(`/boards/${board.id}/share`, { body: { isPublic: p, collab: c } }); onChange({ ...board, share_token: r.token, is_public: p ? 1 : 0, collab: c ? 1 : 0 }); };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
      <div className="card w-full max-w-md space-y-3 p-5" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Share board">
        <div className="font-semibold">Share “{board.title}”</div>
        {!link ? <button className="btn-primary" onClick={() => save()}>Create share link</button> : (
          <>
            <div className="flex gap-2"><input className="input" readOnly value={link} onFocus={(e) => e.target.select()} /><button className="btn-outline" onClick={() => navigator.clipboard.writeText(link)}>Copy</button></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={collab} onChange={(e) => { setCollab(e.target.checked); save(isPublic, e.target.checked); }} /> Signed-in people with the link can edit (live collaboration / mock interviews)</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isPublic} onChange={(e) => { setPublic(e.target.checked); save(e.target.checked, collab); }} /> List in the community gallery</label>
            <button className="btn-ghost text-red-600" onClick={async () => { await api(`/boards/${board.id}/unshare`, { body: {} }); onChange({ ...board, share_token: null, is_public: 0, collab: 0 }); }}>Stop sharing</button>
          </>
        )}
        <div className="text-right"><button className="btn-outline" onClick={onClose}>Done</button></div>
      </div>
    </div>
  );
}

export function BoardPage() {
  const { id } = useParams();
  const [b, setB] = useState<any>(null);
  const [sharing, setSharing] = useState(false);
  useEffect(() => { api(`/boards/${id}`).then(setB); }, [id]);
  if (!b) return <Spinner />;
  const rename = () => { const t = prompt('Board name', b.title); if (t) { setB({ ...b, title: t }); api(`/boards/${b.id}`, { method: 'PUT', body: { title: t } }); } };
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-zinc-200 bg-white px-3 dark:border-zinc-800 dark:bg-zinc-900">
        <Link to="/boards" className="btn-ghost px-2">←</Link>
        <button className="truncate text-sm font-semibold hover:underline" onClick={rename} title="Rename">{b.title}</button>
        <select className="input ml-auto h-8 w-48" value={b.mode} onChange={(e) => { setB({ ...b, mode: e.target.value }); api(`/boards/${b.id}`, { method: 'PUT', body: { mode: e.target.value } }); }} aria-label="Canvas mode">
          {Object.entries(CANVAS_MODES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <Link className="btn-outline" to={`/replay/${b.id}`}>Replay</Link>
        <button className="btn-primary" onClick={() => setSharing(true)}>Share</button>
      </header>
      <div className="min-h-0 flex-1"><Board boardId={b.id} mode={b.mode} initialElements={b.scene.elements} /></div>
      {sharing && <ShareDialog board={b} onClose={() => setSharing(false)} onChange={setB} />}
    </div>
  );
}

export function Replay() {
  const { id } = useParams();
  const [snaps, setSnaps] = useState<{ at: number; elements: any[] }[] | null>(null);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const ex = useRef<any>(null);
  useEffect(() => { api(`/boards/${id}/snapshots`).then((s) => { setSnaps(s); setI(0); }); }, [id]);
  useEffect(() => { if (snaps?.[i]) ex.current?.updateScene({ elements: snaps[i].elements }); }, [i, snaps]);
  useEffect(() => {
    if (!playing || !snaps) return;
    const t = setInterval(() => setI((x) => { if (x >= snaps.length - 1) { setPlaying(false); return x; } return x + 1; }), 350);
    return () => clearInterval(t);
  }, [playing, snaps]);
  if (!snaps) return <Spinner />;
  if (!snaps.length) return <div className="p-8">Nothing recorded for this board yet. <Link className="text-indigo-600" to={`/boards/${id}`}>Open it</Link></div>;
  // Longest pauses between edits = the decisions that took the most time.
  const gaps = snaps.slice(1).map((s, k) => ({ k: k + 1, gap: s.at - snaps[k].at, count: s.elements.length })).sort((a, b) => b.gap - a.gap).slice(0, 4);
  const total = snaps[snaps.length - 1].at - snaps[0].at;
  const mmss = (ms: number) => `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`;
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-zinc-200 bg-white px-3 dark:border-zinc-800 dark:bg-zinc-900">
        <button className="btn-ghost px-2" onClick={() => history.back()}>←</button><span className="text-sm font-semibold">Architecture replay</span>
        <button className="btn-primary" onClick={() => { if (i >= snaps.length - 1) setI(0); setPlaying(!playing); }}>{playing ? 'Pause' : '▶ Play'}</button>
        <input type="range" className="flex-1" min={0} max={snaps.length - 1} value={i} onChange={(e) => { setPlaying(false); setI(+e.target.value); }} aria-label="Replay position" />
        <span className="w-44 text-right font-mono text-xs tabular-nums text-zinc-500">{mmss(snaps[i].at - snaps[0].at)} / {mmss(total)} · {snaps[i].elements.length} el.</span>
      </header>
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1"><Board readOnly initialElements={snaps[0].elements} onApi={(a) => (ex.current = a)} /></div>
        <aside className="w-64 shrink-0 overflow-y-auto border-l border-zinc-200 bg-white p-4 text-sm dark:border-zinc-800 dark:bg-zinc-900">
          <div className="label mb-2">Where time went</div>
          <p className="mb-2 text-xs text-zinc-500">Longest pauses before the next change. Jump to see what you were deciding.</p>
          {gaps.map((g) => <button key={g.k} className="mb-1 block w-full rounded-md border border-zinc-200 px-2 py-1.5 text-left hover:border-indigo-400 dark:border-zinc-800" onClick={() => { setPlaying(false); setI(g.k - 1); }}><b className="tabular-nums">{mmss(g.gap)}</b> <span className="text-xs text-zinc-500">at {mmss(snaps[g.k - 1].at - snaps[0].at)}</span></button>)}
          <div className="label mb-1 mt-4">Recorded</div><p className="text-xs text-zinc-500">{snaps.length} snapshots over {mmss(total)}.</p>
        </aside>
      </div>
    </div>
  );
}

export function Shared() {
  const { token } = useParams();
  const { user } = useApp();
  const [b, setB] = useState<any>(null);
  const [err, setErr] = useState('');
  const [comment, setComment] = useState('');
  useEffect(() => { api(`/shared/${token}`).then(setB).catch((e) => setErr(e.message)); }, [token]);
  if (err) return <div className="p-8">{err}</div>;
  if (!b) return <Spinner />;
  const canEdit = !!user && (b.isOwner || b.collab);
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-zinc-200 bg-white px-3 dark:border-zinc-800 dark:bg-zinc-900">
        <Link to="/" className="flex items-center gap-2 text-sm font-semibold"><Logo /></Link>
        <span className="truncate text-sm font-semibold">{b.title}</span><span className="text-xs text-zinc-500">by {b.owner}</span>
        <span className="badge ml-auto">{canEdit ? 'You can edit · live' : 'View only'}</span>
        {!user && <Link className="btn-primary" to={`/login?next=/s/${token}`}>Sign in to comment{b.collab ? ' or edit' : ''}</Link>}
      </header>
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1"><Board shareToken={token} readOnly={!canEdit} initialElements={b.scene.elements} /></div>
        <aside className="flex w-72 shrink-0 flex-col border-l border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="label mb-2">Comments</div>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
            {b.comments.map((c: any) => <div key={c.id} className="rounded-md bg-zinc-50 p-2 text-sm dark:bg-zinc-800"><div className="text-xs text-zinc-500">{c.name} · {timeAgo(c.created_at)}</div><div className="whitespace-pre-wrap">{c.body}</div></div>)}
            {!b.comments.length && <p className="text-sm text-zinc-500">No comments yet.</p>}
          </div>
          {user && <form className="mt-2 space-y-2" onSubmit={async (e) => { e.preventDefault(); const comments = await api(`/shared/${token}/comments`, { body: { body: comment } }); setB({ ...b, comments }); setComment(''); }}>
            <textarea className="textarea h-20 text-sm" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Leave feedback on this design…" />
            <button className="btn-primary w-full" disabled={!comment.trim()}>Comment</button>
          </form>}
        </aside>
      </div>
    </div>
  );
}

export function Community() {
  const [list, setList] = useState<any[] | null>(null);
  useEffect(() => { api('/public').then(setList); }, []);
  if (!list) return <Spinner />;
  return (
    <div className="mx-auto max-w-5xl p-6 fade-in">
      <h1 className="text-xl font-semibold">Community</h1>
      <p className="text-sm text-zinc-500">Architectures other people chose to publish. Open one to study it and leave feedback. To publish yours, open a board and use Share.</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((b) => (
          <Link key={b.share_token} to={`/s/${b.share_token}`} className="card p-4 hover:border-indigo-400">
            <div className="truncate font-medium">{b.title}</div>
            <div className="text-xs text-zinc-500">{b.problem_slug ? problemBySlug.get(b.problem_slug)?.title ?? '' : 'Free board'} · by {b.owner}</div>
            <div className="mt-2 text-[11px] text-zinc-400">{b.comments} comments · {timeAgo(b.updated_at)}</div>
          </Link>
        ))}
        {!list.length && <div className="card col-span-full p-8 text-center text-sm text-zinc-500">Nothing published yet. Be the first: open a board → Share → List in the community gallery.</div>}
      </div>
    </div>
  );
}
