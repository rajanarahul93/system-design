import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { Spinner } from '../App';
import Markdown from '../components/Markdown';
import { Quiz } from './Learn';
import { courses, readMinutes, courseChapters } from '../../shared/data/courses';
import { problemBySlug } from '../../shared/content';
import type { Chapter, Course, Graph, Level } from '../../shared/types';

const Diagram = lazy(async () => {
  const [{ default: Board }, { graphToElements }] = await Promise.all([import('../components/Board'), import('../lib/diagram')]);
  return { default: ({ g }: { g: Graph }) => <Board readOnly initialElements={graphToElements(g)} /> };
});

const LEVELS: Record<Level, string> = { L1: 'Foundation', L2: 'Core', L3: 'Advanced' };
const levelCls: Record<Level, string> = { L1: '!bg-emerald-100 !text-emerald-700 dark:!bg-emerald-950 dark:!text-emerald-300', L2: '!bg-sky-100 !text-sky-700 dark:!bg-sky-950 dark:!text-sky-300', L3: '!bg-violet-100 !text-violet-700 dark:!bg-violet-950 dark:!text-violet-300' };
const LevelTag = ({ l }: { l: Level }) => <span className={`badge ${levelCls[l]}`} title={LEVELS[l]}>{l}</span>;

type Row = { path_slug: string; lesson: number; score: number; total: number };
export function useProgress() {
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => { api<Row[]>('/quiz').then(setRows).catch(() => setRows([])); }, []);
  const isDone = (c: Chapter) => !!rows?.some((r) => r.path_slug === c.progressKey[0] && r.lesson === c.progressKey[1] && r.total > 0 && r.score === r.total);
  const save = (c: Chapter, score: number, total: number) => api('/quiz', { body: { pathSlug: c.progressKey[0], lesson: c.progressKey[1], score, total } }).then(() =>
    setRows((rs) => [...(rs ?? []).filter((r) => !(r.path_slug === c.progressKey[0] && r.lesson === c.progressKey[1])), { path_slug: c.progressKey[0], lesson: c.progressKey[1], score, total }]));
  return { loaded: !!rows, isDone, save };
}

export function CourseCard({ c, isDone }: { c: Course; isDone: (c: Chapter) => boolean }) {
  const all = courseChapters(c), done = all.filter(isDone).length;
  return (
    <Link to={`/courses/${c.slug}`} className="card block p-5 hover:border-indigo-400">
      <div className="label">{c.slug.toUpperCase()} course</div>
      <div className="mt-1 text-lg font-semibold">{c.title}</div>
      <p className="mt-1 text-sm text-zinc-500">{c.description}</p>
      <div className="mt-3 flex gap-4 text-xs text-zinc-500"><span>{c.modules.length} modules</span><span>{all.length} chapters</span><span>{(all.reduce((s, x) => s + readMinutes(x), 0) / 60).toFixed(1)} hr reading</span></div>
      <div className="mt-3 h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800"><div className="h-1.5 rounded-full bg-indigo-500" style={{ width: `${(done / all.length) * 100}%` }} /></div>
      <div className="mt-1 text-[11px] text-zinc-400">{done}/{all.length} chapters complete</div>
    </Link>
  );
}

export function CourseOverview() {
  const { course } = useParams();
  const c = courses.find((x) => x.slug === course);
  const { loaded, isDone } = useProgress();
  const [level, setLevel] = useState<Level | ''>('');
  if (!c) return <div className="p-8">Course not found.</div>;
  if (!loaded) return <Spinner />;
  const all = courseChapters(c), done = all.filter(isDone).length;
  const next = all.find((x) => !isDone(x)) ?? all[0];
  let n = 0;
  return (
    <div className="mx-auto flex max-w-6xl gap-6 p-6 fade-in">
      <div className="min-w-0 flex-1 space-y-4">
        <div className="card p-6">
          <Link to="/learn" className="text-xs text-zinc-500 hover:underline">← Learning centre</Link>
          <h1 className="mt-1 text-2xl font-semibold">{c.title}</h1>
          <p className="mt-1 text-sm text-zinc-500">{c.description}</p>
          <div className="mt-4 flex gap-8 text-sm">
            <div><div className="label">Modules</div><div className="text-lg font-semibold">{c.modules.length}</div></div>
            <div><div className="label">Chapters</div><div className="text-lg font-semibold">{all.length}</div></div>
            <div><div className="label">Reading time</div><div className="text-lg font-semibold">{(all.reduce((s, x) => s + readMinutes(x), 0) / 60).toFixed(1)} hr</div></div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-zinc-500">Show chapters for:</span>
          {(['', 'L1', 'L2', 'L3'] as const).map((l) => <button key={l} className={`btn h-7 ${level === l ? 'bg-indigo-600 text-white' : 'btn-outline'}`} onClick={() => setLevel(l)}>{l ? `${l} ${LEVELS[l]}` : 'All levels'}</button>)}
        </div>
        {c.modules.map((m, mi) => {
          const chapters = m.chapters.map((ch, ci) => ({ ch, num: `${mi + 1}.${ci + 1}` })).filter(({ ch }) => !level || ch.level === level);
          n += m.chapters.length;
          if (level && !chapters.length) return null;
          return (
            <section key={m.title} id={`m${mi + 1}`} className="card overflow-hidden">
              <div className="border-b border-zinc-200 p-4 dark:border-zinc-800">
                <div className="flex items-baseline gap-2"><span className="font-mono text-sm text-zinc-400">{String(mi + 1).padStart(2, '0')}</span><h2 className="font-semibold">{m.title}</h2></div>
                <p className="mt-0.5 text-xs text-zinc-500">{m.summary}{m.chapters.length ? ` · ${m.chapters.length} chapters · ${m.chapters.reduce((s, x) => s + readMinutes(x), 0)} min` : ''}</p>
              </div>
              {chapters.map(({ ch, num }) => (
                <Link key={ch.slug} to={`/courses/${c.slug}/${ch.slug}`} className="flex items-center gap-3 border-b border-zinc-100 px-4 py-2.5 last:border-0 hover:bg-zinc-50 dark:border-zinc-800/60 dark:hover:bg-zinc-800/40">
                  <span className="w-8 shrink-0 font-mono text-xs text-zinc-400">{num}</span>
                  <div className="min-w-0 flex-1"><div className="text-sm font-medium">{ch.title}</div><div className="truncate text-xs text-zinc-500">{ch.subtitle}</div></div>
                  <LevelTag l={ch.level} /><span className="w-12 text-right text-xs text-zinc-400">{readMinutes(ch)} min</span>
                  <span className={`w-4 text-center text-sm ${isDone(ch) ? 'text-emerald-500' : 'text-zinc-300 dark:text-zinc-700'}`} aria-label={isDone(ch) ? 'Complete' : 'Not complete'}>{isDone(ch) ? '✓' : '○'}</span>
                </Link>
              ))}
              {!level && m.problems && (
                <div className="grid gap-2 p-4 sm:grid-cols-2">
                  {m.problems.map((s) => problemBySlug.get(s)).filter(Boolean).map((p) => (
                    <Link key={p!.slug} to={`/problems/${p!.slug}`} className="rounded-md border border-zinc-200 p-3 text-sm hover:border-indigo-400 dark:border-zinc-800"><div className="font-medium">{p!.title}</div><div className="line-clamp-1 text-xs text-zinc-500">{p!.summary}</div></Link>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
      <aside className="hidden w-64 shrink-0 space-y-4 lg:block">
        <div className="card sticky top-4 p-4">
          <div className="flex justify-between text-sm"><span className="font-medium">Your progress</span><span className="text-indigo-600">{Math.round((done / all.length) * 100)}%</span></div>
          <div className="mt-2 h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800"><div className="h-1.5 rounded-full bg-indigo-500" style={{ width: `${(done / all.length) * 100}%` }} /></div>
          <div className="mt-1 text-xs text-zinc-500">{done} of {all.length} chapters complete</div>
          <Link to={`/courses/${c.slug}/${next.slug}`} className="btn-primary mt-3 w-full">{done ? 'Continue' : 'Start course'} →</Link>
          <div className="label mt-5 mb-1">Contents</div>
          <ol className="space-y-0.5 text-sm">{c.modules.map((m, i) => <li key={m.title}><a href={`#m${i + 1}`} className="block rounded px-1 py-0.5 text-zinc-600 hover:bg-zinc-50 dark:text-zinc-400 dark:hover:bg-zinc-800/50"><span className="mr-1 font-mono text-xs text-zinc-400">{String(i + 1).padStart(2, '0')}</span>{m.title}</a></li>)}</ol>
        </div>
      </aside>
    </div>
  );
}

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// Headings outside code fences, in document order, matching the h2/h3 the markdown renders.
const headings = (md: string) => md.replace(/```[\s\S]*?```/g, '').split('\n').map((l) => /^(##|###) (.+)/.exec(l)).filter(Boolean).map((m) => ({ depth: m![1].length, text: m![2].replace(/[*`_]/g, '') }));

export function ChapterPage() {
  const { course, chapter } = useParams();
  const c = courses.find((x) => x.slug === course);
  const all = c ? courseChapters(c) : [];
  const idx = all.findIndex((x) => x.slug === chapter);
  const ch = all[idx];
  const { loaded, isDone, save } = useProgress();
  const art = useRef<HTMLDivElement>(null);
  const toc = useMemo(() => (ch ? headings(ch.body) : []), [ch]);
  const mi = c?.modules.findIndex((m) => m.chapters.includes(ch)) ?? -1;
  useEffect(() => { // give rendered headings ids so the contents list can jump to them
    art.current?.querySelectorAll('h2, h3').forEach((h, i) => { h.id = slugify(toc[i]?.text ?? h.textContent ?? '') || `h${i}`; });
    window.scrollTo(0, 0);
  }, [ch, toc, loaded]);
  if (!c || !ch) return <div className="p-8">Chapter not found.</div>;
  if (!loaded) return <Spinner />;
  const m = c.modules[mi], prev = all[idx - 1], next = all[idx + 1];
  const done = isDone(ch);
  const markDone = () => save(ch, Math.max(1, ch.quiz.length), Math.max(1, ch.quiz.length));
  return (
    <div className="mx-auto flex max-w-7xl gap-6 p-6 fade-in">
      <nav className="hidden w-56 shrink-0 md:block" aria-label="Module chapters">
        <Link to={`/courses/${c.slug}`} className="text-xs text-zinc-500 hover:underline">← {c.title} course</Link>
        <div className="label mt-3">Module {mi + 1} of {c.modules.length}</div>
        <div className="mt-0.5 text-sm font-semibold">{m.title}</div>
        <ol className="mt-2 space-y-0.5">{m.chapters.map((x) => (
          <li key={x.slug}><Link to={`/courses/${c.slug}/${x.slug}`} className={`flex items-start gap-2 rounded-md px-2 py-1.5 text-sm ${x === ch ? 'bg-indigo-50 font-medium text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300' : 'text-zinc-600 hover:bg-zinc-50 dark:text-zinc-400 dark:hover:bg-zinc-800/50'}`}>
            <span className={`mt-0.5 text-xs ${isDone(x) ? 'text-emerald-500' : 'text-zinc-300 dark:text-zinc-700'}`}>{isDone(x) ? '✓' : '○'}</span><span className="flex-1">{x.title}</span></Link></li>
        ))}</ol>
      </nav>
      <article className="min-w-0 flex-1" ref={art}>
        <div className="label">Module {mi + 1}: {m.title}</div>
        <h1 className="mt-1 text-2xl font-semibold">{ch.title}</h1>
        <p className="mt-1 text-zinc-500">{ch.subtitle}</p>
        <div className="mt-2 flex items-center gap-3 text-xs text-zinc-500"><span>{readMinutes(ch)} min read</span><span>Chapter {idx + 1} of {all.length}</span><LevelTag l={ch.level} />{done && <span className="badge !bg-emerald-100 !text-emerald-700">Complete</span>}</div>
        {ch.diagram && <div className="card mt-5 overflow-hidden"><div className="label border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">Diagram</div><div className="h-[340px]"><Suspense fallback={<Spinner />}><Diagram g={ch.diagram} /></Suspense></div></div>}
        <Markdown text={ch.body} className="mt-5" />
        {!!ch.practice?.length && (
          <div className="card mt-6 p-4"><div className="label mb-2">Practise it</div>
            <div className="grid gap-2 sm:grid-cols-2">{ch.practice.map((s) => problemBySlug.get(s)).filter(Boolean).map((p) => <Link key={p!.slug} to={`/problems/${p!.slug}`} className="rounded-md border border-zinc-200 p-3 text-sm hover:border-indigo-400 dark:border-zinc-800"><div className="font-medium">{p!.title}</div><div className="text-xs text-zinc-500">{p!.kind} · {p!.difficulty}</div></Link>)}</div>
          </div>
        )}
        {!!ch.quiz.length && <div className="card mt-4 p-4"><div className="label mb-3">Check your understanding</div><Quiz quiz={ch.quiz} onDone={(score) => save(ch, score, ch.quiz.length)} /></div>}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          {prev ? <Link className="btn-outline" to={`/courses/${c.slug}/${prev.slug}`}>← {prev.title}</Link> : <span />}
          {!done && <button className="btn-outline" onClick={markDone}>Mark complete</button>}
          {next ? <Link className="btn-primary" to={`/courses/${c.slug}/${next.slug}`} onClick={() => !done && markDone()}>{next.title} →</Link> : <Link className="btn-primary" to={`/courses/${c.slug}`} onClick={() => !done && markDone()}>Finish course</Link>}
        </div>
      </article>
      {toc.length > 1 && (
        <aside className="hidden w-52 shrink-0 xl:block" aria-label="On this page">
          <div className="sticky top-4"><div className="label mb-2">On this page</div>
            <ol className="space-y-1 text-[13px]">{toc.map((h, i) => <li key={i} className={h.depth === 3 ? 'pl-3' : ''}><a href={`#${slugify(h.text)}`} className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100" onClick={(e) => { e.preventDefault(); document.getElementById(slugify(h.text))?.scrollIntoView({ behavior: 'smooth' }); }}>{h.text}</a></li>)}</ol>
          </div>
        </aside>
      )}
    </div>
  );
}
