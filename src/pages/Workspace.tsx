import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import { api } from '../api';
import { useApp, Spinner } from '../App';
import Board from '../components/Board';
import { useProblem, Requirements, DiffBadge } from './Problems';
import { graphToElements, CANVAS_MODES } from '../lib/diagram';
import { runPython, withTests } from '../lib/python';
import { extractGraph } from '../../shared/scene';
import { parseUml, umlToCode, diffUmlCode } from '../../shared/uml';

type Mode = 'guided' | 'independent' | 'interview';
type BoardRow = { id: number; title: string; mode: string; scene?: { elements: any[] } };
type Msg = { role: 'user' | 'assistant'; content: string };
const LANGS = { python: 'Python', java: 'Java', cpp: 'C++' } as const;
type Lang = keyof typeof LANGS;

export default function Workspace() {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const mode = (params.get('mode') ?? 'independent') as Mode;
  const minutes = Number(params.get('minutes') ?? 45);
  const { problem: p, loading } = useProblem(slug);
  const nav = useNavigate();
  const { theme } = useApp();

  const [attempt, setAttempt] = useState<any>(null);
  const [boards, setBoards] = useState<BoardRow[]>([]);
  const [board, setBoard] = useState<BoardRow | null>(null);
  const [panel, setPanel] = useState<'problem' | 'notes' | 'hints' | 'interviewer' | 'reference'>('problem');
  const [view, setView] = useState<'board' | 'code' | 'split'>('board');
  const [notes, setNotes] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const excalidraw = useRef<any>(null);
  const [liveElements, setLiveElements] = useState<readonly any[]>([]);
  const codeRef = useRef<{ lang: Lang; code: string }>({ lang: 'python', code: '' });

  // Start (or resume) the attempt and pick a board. Interview and independent attempts get a fresh blank board.
  useEffect(() => {
    if (!p) return;
    (async () => {
      try {
        const key = `attempt:${p.slug}:${mode}`;
        const prev = sessionStorage.getItem(key);
        let a = prev ? await api(`/attempts/${prev}`).catch(() => null) : null;
        if (a?.submitted_at) a = null;
        const list = await api<BoardRow[]>(`/boards?problem=${p.slug}`);
        let b: BoardRow | undefined = a?.board_id ? list.find((x) => x.id === a.board_id) : undefined;
        if (!b && mode === 'guided' && list.length) b = list[0];
        if (!b) {
          const title = mode === 'guided' ? 'Main board' : `${mode === 'interview' ? 'Interview' : 'Solo attempt'} · ${new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`;
          b = await api<BoardRow>('/boards', { body: { problemSlug: p.slug, title, mode: p.kind === 'LLD' ? 'uml' : 'hld' } });
          list.unshift(b);
        }
        if (!a) { a = await api('/attempts', { body: { problemSlug: p.slug, mode, boardId: b.id, timeLimitSec: mode === 'interview' ? minutes * 60 : null } }); sessionStorage.setItem(key, String(a.id)); }
        else if (a.board_id !== b.id) api(`/attempts/${a.id}`, { method: 'PUT', body: { boardId: b.id } });
        setBoards(list); setAttempt(a);
        setBoard(await api<BoardRow>(`/boards/${b.id}`));
        setNotes((await api(`/notes/${p.slug}`)).content ?? '');
        if (mode === 'interview') setPanel('interviewer');
      } catch (e: any) { setError(e.message); }
    })();
  }, [p?.slug, mode]);

  // Timer: countdown in interview mode, stopwatch otherwise.
  useEffect(() => {
    if (!attempt) return;
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - attempt.started_at) / 1000)), 1000);
    return () => clearInterval(t);
  }, [attempt]);
  const remaining = attempt?.time_limit_sec ? attempt.time_limit_sec - elapsed : null;
  useEffect(() => { if (remaining !== null && remaining <= 0 && !submitting && attempt) submit(true); }, [remaining]);

  // Notes autosave.
  const notesTimer = useRef<ReturnType<typeof setTimeout>>();
  const onNotes = (v: string) => { setNotes(v); clearTimeout(notesTimer.current); notesTimer.current = setTimeout(() => api(`/notes/${p!.slug}`, { method: 'PUT', body: { content: v } }), 700); };

  const switchBoard = async (id: number | 'new') => {
    let b: BoardRow;
    if (id === 'new') {
      const title = prompt('Board name', `Board ${boards.length + 1}`);
      if (!title) return;
      b = await api<BoardRow>('/boards', { body: { problemSlug: p!.slug, title, mode: board?.mode ?? 'freehand' } });
      setBoards([b, ...boards]);
    } else b = await api<BoardRow>(`/boards/${id}`);
    setBoard(b);
    if (attempt) api(`/attempts/${attempt.id}`, { method: 'PUT', body: { boardId: b.id } });
  };
  const setCanvasMode = (m: string) => { setBoard({ ...board!, mode: m }); api(`/boards/${board!.id}`, { method: 'PUT', body: { mode: m } }); };

  async function submit(auto = false) {
    if (!auto && !confirm('Submit your solution for evaluation? You can keep practising afterwards in a new attempt.')) return;
    setSubmitting(true);
    try {
      clearTimeout(notesTimer.current);
      await api(`/notes/${p!.slug}`, { method: 'PUT', body: { content: notes } });
      if (excalidraw.current && board) await api(`/boards/${board.id}`, { method: 'PUT', body: { scene: { elements: excalidraw.current.getSceneElements() } } });
      const r = await api(`/attempts/${attempt.id}/submit`, { body: { notes, code: codeRef.current.code ? `// ${LANGS[codeRef.current.lang]}\n${codeRef.current.code}` : '' } });
      sessionStorage.removeItem(`attempt:${p!.slug}:${mode}`);
      nav(`/attempts/${r.id}`);
    } catch (e: any) { setError(e.message); setSubmitting(false); }
  }

  if (loading || (!attempt && !error)) return <Spinner />;
  if (!p) return <div className="p-8">Problem not found.</div>;
  if (error && !attempt) return <div className="p-8 text-red-600">{error}</div>;

  const clock = (s: number) => `${s < 0 ? '-' : ''}${String(Math.floor(Math.abs(s) / 60)).padStart(2, '0')}:${String(Math.abs(s) % 60).padStart(2, '0')}`;
  const tabs = [['problem', 'Problem'], ['notes', 'Notes'], ...(mode === 'guided' ? [['hints', `Hints (${p.hints.length})`], ['reference', 'Reference']] : []), ...(mode !== 'independent' ? [['interviewer', 'Interviewer']] : [])] as const;
  const hasCode = p.kind === 'LLD';

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-zinc-200 bg-white px-3 dark:border-zinc-800 dark:bg-zinc-900">
        <Link to={`/problems/${p.slug}`} className="btn-ghost px-2" title="Leave workspace (progress is saved)">←</Link>
        <div className="flex min-w-0 items-center gap-2 text-sm font-semibold"><span className="truncate">{p.title}</span><span className="shrink-0"><DiffBadge d={p.difficulty} /></span>
        </div>
        <span className="badge shrink-0 whitespace-nowrap capitalize">{mode === 'interview' ? 'Interview simulation' : `${mode} practice`}</span>
        <div className={`ml-2 font-mono text-sm tabular-nums ${remaining !== null && remaining < 300 ? 'text-red-600' : 'text-zinc-600 dark:text-zinc-300'}`} aria-live="polite" title={remaining !== null ? 'Time remaining' : 'Time spent'}>
          {remaining !== null ? clock(remaining) : clock(elapsed)}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {hasCode && <div className="flex shrink-0 rounded-md border border-zinc-200 p-0.5 dark:border-zinc-800">{(['board', 'split', 'code'] as const).map((v) => <button key={v} className={`btn h-7 capitalize ${view === v ? 'bg-zinc-100 dark:bg-zinc-800' : 'text-zinc-500'}`} onClick={() => setView(v)}>{v}</button>)}</div>}
          <select className="input h-8 w-40" value={board?.id} onChange={(e) => switchBoard(e.target.value === 'new' ? 'new' : +e.target.value)} aria-label="Board">
            {boards.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}<option value="new">+ New board…</option>
          </select>
          <select className="input hidden h-8 w-44 shrink-0 md:block" value={board?.mode} onChange={(e) => setCanvasMode(e.target.value)} aria-label="Canvas mode">
            {Object.entries(CANVAS_MODES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <button className="btn-ghost hidden md:inline-flex" onClick={() => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()}>⛶</button>
          <button className="btn-primary" disabled={submitting} onClick={() => submit()}>{submitting ? 'Evaluating…' : 'Submit'}</button>
        </div>
      </header>
      {error && <div className="bg-red-50 px-3 py-1 text-sm text-red-700">{error}</div>}
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[340px] shrink-0 flex-col border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex shrink-0 overflow-x-auto border-b border-zinc-200 dark:border-zinc-800">
            {tabs.map(([k, l]) => <button key={k} className={`tab whitespace-nowrap ${panel === k ? 'tab-active' : ''}`} onClick={() => setPanel(k as any)}>{l}</button>)}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {panel === 'problem' && <Requirements p={p} showQuestions={mode === 'guided'} />}
            {panel === 'notes' && (
              <div className="flex h-full flex-col gap-2">
                <p className="text-xs text-zinc-500">Assumptions, requirements, estimates, trade-offs. The evaluator reads these.</p>
                <textarea className="textarea min-h-0 flex-1 font-mono text-[13px]" value={notes} onChange={(e) => onNotes(e.target.value)} placeholder={p.kind === 'HLD' ? '## Assumptions\n- 100M DAU…\n\n## Estimates\n- QPS = …\n\n## Trade-offs\n- …' : '## Assumptions\n- …\n\n## Entities\n- …\n\n## Patterns & why\n- …'} />
              </div>
            )}
            {panel === 'hints' && <Hints p={p} attemptId={attempt.id} />}
            {panel === 'reference' && <ReferencePanel p={p} onInsert={(els) => excalidraw.current?.updateScene({ elements: [...excalidraw.current.getSceneElements(), ...els] })} />}
            {panel === 'interviewer' && <Interviewer attemptId={attempt.id} initial={attempt.transcript} notes={notes} auto={mode === 'interview'} />}
          </div>
        </aside>
        <section className="flex min-w-0 flex-1 overflow-hidden">
          {(view !== 'code' || !hasCode) && board && (
            <div className={`${view === 'split' && hasCode ? 'w-1/2 border-r border-zinc-200 dark:border-zinc-800' : 'flex-1'} min-w-0`}>
              <Board key={board.id} boardId={board.id} mode={board.mode} initialElements={board.scene?.elements ?? []} onApi={(a) => (excalidraw.current = a)} onChange={setLiveElements} />
            </div>
          )}
          {hasCode && view !== 'board' && (
            <div className={`${view === 'split' ? 'w-1/2' : 'flex-1'} min-w-0`}>
              <CodePanel p={p} theme={theme} elements={liveElements} showReference={mode === 'guided'} onCode={(lang, code) => (codeRef.current = { lang, code })} />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Hints({ p, attemptId }: { p: any; attemptId: number }) {
  const [shown, setShown] = useState(0);
  return (
    <div className="space-y-3">
      <p className="text-xs text-zinc-500">Hints go from gentle to specific. Each one used lowers your score slightly.</p>
      {p.hints.slice(0, shown).map((h: string, i: number) => <div key={i} className="card p-3 text-sm fade-in"><div className="label mb-1">Hint {i + 1}</div>{h}</div>)}
      {shown < p.hints.length
        ? <button className="btn-outline w-full" onClick={() => { setShown(shown + 1); api(`/attempts/${attemptId}`, { method: 'PUT', body: { hintUsed: true } }); }}>Reveal hint {shown + 1} of {p.hints.length}</button>
        : <p className="text-xs text-zinc-500">No more hints. Check the Reference tab or ask the interviewer.</p>}
      {shown >= 2 && !!p.clarifyingQuestions.length && <div className="card p-3 text-sm"><div className="label mb-1">Clarified requirements</div><ul className="list-disc space-y-1 pl-4">{p.clarifyingQuestions.map((c: any) => <li key={c.q}><b>{c.q}</b> {c.a}</li>)}</ul></div>}
    </div>
  );
}

function ReferencePanel({ p, onInsert }: { p: any; onInsert: (els: any[]) => void }) {
  const [open, setOpen] = useState(false);
  if (!open) return <div className="space-y-2 text-sm"><p className="text-zinc-500">Peeking early cuts what you learn. Use it when you're stuck on structure.</p><button className="btn-outline w-full" onClick={() => setOpen(true)}>Show reference design</button></div>;
  return (
    <div className="space-y-3 text-sm">
      <div className="label">Reference {p.kind === 'LLD' ? 'classes' : 'components'}</div>
      <ul className="space-y-1">{p.reference.nodes.map((n: any) => <li key={n.id} className="whitespace-pre-wrap rounded bg-zinc-50 p-2 font-mono text-[12px] dark:bg-zinc-800">{n.label}</li>)}</ul>
      <button className="btn-outline w-full" onClick={() => onInsert(graphToElements(p.reference) as any[])}>Insert reference diagram on board</button>
    </div>
  );
}

function Interviewer({ attemptId, initial, notes, auto }: { attemptId: number; initial: Msg[]; notes: string; auto: boolean }) {
  const [msgs, setMsgs] = useState<Msg[]>(initial ?? []);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState('');
  const end = useRef<HTMLDivElement>(null);
  // Voice mode: the browser's own speech recognition and synthesis; nothing extra is sent anywhere.
  const SR = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
  const rec = useRef<any>(null);
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useState('');
  const [speak, setSpeak] = useState(() => localStorage.getItem('dd-speak') === '1');
  const spoken = useRef((initial ?? []).length);
  const toggleMic = () => {
    if (listening) { rec.current?.stop(); return; }
    const r = new SR(); r.continuous = true; r.interimResults = true; r.lang = navigator.language || 'en-US';
    const base = text ? text.trimEnd() + ' ' : '';
    r.onresult = (e: any) => setText(base + Array.from(e.results as ArrayLike<any>).map((x: any) => x[0].transcript).join(''));
    r.onend = () => setListening(false);
    r.onerror = (e: any) => { setListening(false); setMicError(e.error === 'not-allowed' ? 'Microphone access is blocked. Allow it in your browser to speak answers.' : `Voice input stopped (${e.error}).`); };
    rec.current = r; setMicError(''); speechSynthesis.cancel(); r.start(); setListening(true);
  };
  useEffect(() => () => { rec.current?.stop(); speechSynthesis.cancel(); }, []);
  useEffect(() => {
    const fresh = msgs.slice(spoken.current).filter((m) => m.role === 'assistant');
    spoken.current = msgs.length;
    if (speak && fresh.length && 'speechSynthesis' in window) fresh.forEach((m) => speechSynthesis.speak(new SpeechSynthesisUtterance(m.content)));
  }, [msgs, speak]);
  const send = async (message: string) => {
    rec.current?.stop();
    setBusy(true);
    if (message) setMsgs((m) => [...m, { role: 'user', content: message }]);
    try { const r = await api(`/attempts/${attemptId}/interviewer`, { body: { message, notes } }); setMsgs(r.transcript); setSource(r.source); }
    catch (e: any) { setMsgs((m) => [...m, { role: 'assistant', content: `(${e.message})` }]); }
    finally { setBusy(false); }
  };
  useEffect(() => { if (auto && !msgs.length) send(''); }, []);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs]);
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
        {!msgs.length && <div className="text-sm text-zinc-500">The interviewer reads your board and notes and asks the questions a real interviewer would. <button className="btn-outline mt-2 w-full" onClick={() => send('')} disabled={busy}>Start the conversation</button></div>}
        {msgs.map((m, i) => (
          <div key={i} className={`rounded-lg p-2.5 text-sm ${m.role === 'assistant' ? 'bg-zinc-100 dark:bg-zinc-800' : 'ml-6 bg-indigo-50 dark:bg-indigo-950/50'}`}>
            <div className="label mb-0.5">{m.role === 'assistant' ? 'Interviewer' : 'You'}</div><div className="whitespace-pre-wrap">{m.content}</div>
          </div>
        ))}
        {busy && <div className="text-xs text-zinc-400">Interviewer is thinking…</div>}
        <div ref={end} />
      </div>
      <form className="mt-2 flex shrink-0 flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { send(text.trim()); setText(''); } }}>
        <textarea className="textarea h-20 text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder="Explain your reasoning…" onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) (e.currentTarget.form as HTMLFormElement).requestSubmit(); }} />
        {micError && <p className="text-xs text-red-600" role="alert">{micError}</p>}
        <div className="flex items-center gap-2 text-[11px] text-zinc-400">
          {SR && <button type="button" className={`btn h-8 ${listening ? 'bg-red-600 text-white hover:bg-red-500' : 'btn-outline'}`} onClick={toggleMic} aria-pressed={listening} title="Speak your answer">{listening ? '● Listening… stop' : '🎙 Speak'}</button>}
          {'speechSynthesis' in window && <label className="flex cursor-pointer items-center gap-1"><input type="checkbox" checked={speak} onChange={(e) => { setSpeak(e.target.checked); localStorage.setItem('dd-speak', e.target.checked ? '1' : '0'); if (!e.target.checked) speechSynthesis.cancel(); }} />Read replies aloud</label>}
          <span className="ml-auto">{source === 'offline' ? 'Offline interviewer' : source ? 'AI interviewer' : ''}</span>
          <button className="btn-primary" disabled={busy || !text.trim()}>Reply ⌘↵</button>
        </div>
      </form>
    </div>
  );
}

function CodePanel({ p, theme, elements, showReference, onCode }: { p: any; theme: string; elements: readonly any[]; showReference: boolean; onCode: (l: Lang, c: string) => void }) {
  const [lang, setLang] = useState<Lang>('python');
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const [out, setOut] = useState('');
  const [running, setRunning] = useState(false);
  const [summary, setSummary] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const starter = (l: Lang) => (l === 'python' ? p.code?.python.starter : p.code?.[l]) ?? '';
  useEffect(() => { api(`/code/${p.slug}`).then((c) => { setCodes(c); setLoaded(true); }); }, [p.slug]);
  const code = codes[lang] ?? starter(lang);
  useEffect(() => { onCode(lang, code); }, [lang, code]);
  const edit = (v = '') => {
    setCodes((c) => ({ ...c, [lang]: v }));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => api(`/code/${p.slug}/${lang}`, { method: 'PUT', body: { code: v } }), 800);
  };
  const run = async (tests: boolean) => {
    setRunning(true); setOut(lang === 'python' ? 'Starting Python (first run downloads the runtime)…' : 'Compiling in sandbox…'); setSummary('');
    try {
      if (lang === 'python') {
        const r = await runPython(tests && p.code ? withTests(code, p.code.python.tests) : code);
        const m = r.out.match(/__SUMMARY__ (\d+)\/(\d+)(.*)/);
        setSummary(m ? `${m[1]}/${m[2]} tests passed${m[3]}` : r.ok ? 'Finished' : 'Error');
        setOut(r.out.replace(/__SUMMARY__.*\n?/, '') || '(no output)');
      } else {
        const r = await api('/run', { body: { language: lang, code } });
        setOut(r.error ?? (r.timedOut ? `${r.stdout}\nTimed out.` : r.stdout || '(no output)'));
        setSummary(r.error ? 'Unavailable' : r.exitCode === 0 ? 'Exit 0' : `Exit ${r.exitCode}`);
      }
    } catch (e: any) { setOut(e.message); } finally { setRunning(false); }
  };
  const uml = useMemo(() => parseUml(extractGraph(elements as any[])), [elements]);
  const drift = diffUmlCode(uml, code);
  if (!loaded) return <Spinner />;
  return (
    <div className="flex h-full flex-col bg-white dark:bg-zinc-900">
      <div className="flex h-10 shrink-0 items-center gap-2 overflow-x-auto border-b border-zinc-200 px-2 dark:border-zinc-800">
        <select className="input h-7 w-24" value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label="Language">{Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <button className="btn-outline h-7" disabled={running} onClick={() => run(false)}>Run</button>
        {lang === 'python' && p.code && <button className="btn-primary h-7 whitespace-nowrap" disabled={running} onClick={() => run(true)}>Run tests</button>}
        <div className="ml-auto flex gap-1">
          <button className="btn-ghost h-7 whitespace-nowrap text-xs" disabled={!uml.length} title="Generate class skeletons from the UML boxes on your board" onClick={() => { if (confirm(`Replace the ${LANGS[lang]} editor with a skeleton generated from ${uml.length} classes on your board?`)) edit(umlToCode(uml, lang)); }}>UML → code</button>
          <button className="btn-ghost h-7 text-xs" onClick={() => confirm('Reset to the starter code?') && edit(starter(lang))}>Reset</button>
          {showReference && lang === 'python' && p.code && <button className="btn-ghost h-7 text-xs" onClick={() => setOut(p.code.python.solution)}>Show reference</button>}
        </div>
      </div>
      {(drift.missingInCode.length > 0 || drift.missingInDiagram.length > 0) && uml.length > 0 && (
        <div className="shrink-0 border-b border-amber-200 bg-amber-50 px-3 py-1 text-[11px] text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
          Diagram ↔ code drift: {drift.missingInCode.length ? `in diagram, not code: ${drift.missingInCode.join(', ')}. ` : ''}{drift.missingInDiagram.length ? `in code, not diagram: ${drift.missingInDiagram.join(', ')}.` : ''}
        </div>
      )}
      <div className="min-h-0 flex-1">
        <Editor language={lang === 'cpp' ? 'cpp' : lang} value={code} onChange={edit} theme={theme === 'dark' ? 'vs-dark' : 'light'} options={{ minimap: { enabled: false }, fontSize: 13, scrollBeyondLastLine: false, tabSize: 4 }} />
      </div>
      <div className="h-44 shrink-0 overflow-auto border-t border-zinc-200 bg-zinc-950 p-2 font-mono text-[12px] text-zinc-200 dark:border-zinc-800">
        <div className="mb-1 flex justify-between text-zinc-500"><span>Output</span><span className={/^(\d+)\/\1 tests/.test(summary) && !summary.startsWith('0/') ? 'text-emerald-400' : 'text-amber-400'}>{summary}</span></div>
        <pre className="whitespace-pre-wrap">{out.split('\n').map((l, i) => <div key={i} className={l.startsWith('PASS') ? 'text-emerald-400' : l.startsWith('FAIL') ? 'text-red-400' : l.startsWith('SKIP') ? 'text-zinc-500' : ''}>{l}</div>)}</pre>
      </div>
    </div>
  );
}
