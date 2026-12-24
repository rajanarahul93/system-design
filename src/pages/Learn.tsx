import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Spinner } from '../App';
import Markdown from '../components/Markdown';
import Board from '../components/Board';
import { graphToElements } from '../lib/diagram';
import { runPython } from '../lib/python';
import { learningPaths } from '../../shared/data/learning';
import { patterns } from '../../shared/data/patterns';
import { conceptQuestions } from '../../shared/data/daily';
import { problems } from '../../shared/content';
import type { Quiz as Q } from '../../shared/types';
import { courses } from '../../shared/data/courses';
import { CourseCard, useProgress } from './Courses';

function useQuizResults() {
  const [r, setR] = useState<{ path_slug: string; lesson: number; score: number; total: number }[]>([]);
  useEffect(() => { api('/quiz').then(setR).catch(() => {}); }, []);
  return r;
}

export default function Learn() {
  const results = useQuizResults();
  const { isDone } = useProgress();
  return (
    <div className="mx-auto max-w-5xl p-6 fade-in">
      <h1 className="text-xl font-semibold">Learning centre</h1>
      <p className="text-sm text-zinc-500">Two structured courses with diagrams, quizzes and progress, plus short topic paths. Finish a chapter, then apply it on a problem.</p>
      <div className="mt-5 grid gap-4 md:grid-cols-2">{courses.map((c) => <CourseCard key={c.slug} c={c} isDone={isDone} />)}</div>
      <h2 className="mt-8 font-semibold">Topic paths</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {learningPaths.map((p) => {
          const done = results.filter((r) => r.path_slug === p.slug && r.score === r.total).length;
          return (
            <Link key={p.slug} to={`/learn/${p.slug}`} className="card p-4 hover:border-indigo-400">
              <div className="font-medium">{p.title}</div><div className="mt-1 line-clamp-2 text-xs text-zinc-500">{p.description}</div>
              <div className="mt-3 h-1 rounded-full bg-zinc-100 dark:bg-zinc-800"><div className="h-1 rounded-full bg-indigo-500" style={{ width: `${(done / p.lessons.length) * 100}%` }} /></div>
              <div className="mt-1 text-[11px] text-zinc-400">{done}/{p.lessons.length} lessons mastered</div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function Quiz({ quiz, onDone }: { quiz: Q[]; onDone?: (score: number) => void }) {
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [checked, setChecked] = useState(false);
  useEffect(() => { setPicked({}); setChecked(false); }, [quiz]);
  const score = quiz.filter((q, i) => picked[i] === q.answer).length;
  return (
    <div className="space-y-4">
      {quiz.map((q, i) => (
        <fieldset key={i} className="space-y-1.5">
          <legend className="text-sm font-medium">{i + 1}. {q.q}</legend>
          {q.options.map((o, j) => {
            const state = checked ? (j === q.answer ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40' : picked[i] === j ? 'border-red-400 bg-red-50 dark:bg-red-950/40' : '') : picked[i] === j ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40' : '';
            return <label key={j} className={`flex cursor-pointer items-start gap-2 rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800 ${state}`}><input type="radio" className="mt-0.5" name={`q${i}`} checked={picked[i] === j} disabled={checked} onChange={() => setPicked({ ...picked, [i]: j })} />{o}</label>;
          })}
          {checked && <p className="text-xs text-zinc-500">{q.explain}</p>}
        </fieldset>
      ))}
      {!checked ? <button className="btn-primary" disabled={Object.keys(picked).length < quiz.length} onClick={() => { setChecked(true); onDone?.(score); }}>Check answers</button>
        : <div className="flex items-center gap-3 text-sm"><b>{score}/{quiz.length} correct</b><button className="btn-outline" onClick={() => { setPicked({}); setChecked(false); }}>Retry</button></div>}
    </div>
  );
}

export function LearnPath() {
  const { slug } = useParams();
  const path = learningPaths.find((p) => p.slug === slug);
  const [i, setI] = useState(0);
  if (!path) return <div className="p-8">Path not found.</div>;
  const lesson = path.lessons[i];
  return (
    <div className="mx-auto flex max-w-5xl gap-6 p-6 fade-in">
      <nav className="hidden w-52 shrink-0 md:block">
        <Link to="/learn" className="text-xs text-zinc-500 hover:underline">← Learning centre</Link>
        <div className="mt-2 font-semibold">{path.title}</div>
        <ol className="mt-3 space-y-1">{path.lessons.map((l, j) => <li key={j}><button className={`w-full rounded-md px-2 py-1.5 text-left text-sm ${j === i ? 'bg-zinc-100 font-medium dark:bg-zinc-800' : 'text-zinc-600 hover:bg-zinc-50 dark:text-zinc-400 dark:hover:bg-zinc-800/50'}`} onClick={() => setI(j)}>{j + 1}. {l.title}</button></li>)}</ol>
      </nav>
      <article className="min-w-0 flex-1">
        <h1 className="text-xl font-semibold">{lesson.title}</h1>
        <Markdown text={lesson.body} className="mt-3" />
        <div className="card mt-6 p-4"><div className="label mb-3">Check your understanding</div><Quiz quiz={lesson.quiz} onDone={(score) => api('/quiz', { body: { pathSlug: path.slug, lesson: i, score, total: lesson.quiz.length } })} /></div>
        <div className="mt-4 flex justify-between">
          <button className="btn-outline" disabled={i === 0} onClick={() => setI(i - 1)}>← Previous</button>
          <button className="btn-outline" disabled={i === path.lessons.length - 1} onClick={() => setI(i + 1)}>Next →</button>
        </div>
      </article>
    </div>
  );
}

export function Patterns() {
  const { slug } = useParams();
  const nav = useNavigate();
  const p = patterns.find((x) => x.slug === slug) ?? patterns[0];
  const [lang, setLang] = useState<'python' | 'java'>('python');
  const [out, setOut] = useState('');
  const elements = useMemo(() => graphToElements(p.structure), [p]);
  useEffect(() => setOut(''), [p]);
  return (
    <div className="flex h-full fade-in">
      <nav className="hidden w-52 shrink-0 overflow-y-auto border-r border-zinc-200 p-3 md:block dark:border-zinc-800">
        {['Creational', 'Structural', 'Behavioral', 'Architectural'].map((cat) => (
          <div key={cat} className="mb-3"><div className="label mb-1 px-2">{cat}</div>
            {patterns.filter((x) => x.category === cat).map((x) => <button key={x.slug} onClick={() => nav(`/patterns/${x.slug}`)} className={`block w-full rounded-md px-2 py-1.5 text-left text-sm ${x.slug === p.slug ? 'bg-zinc-100 font-medium dark:bg-zinc-800' : 'text-zinc-600 hover:bg-zinc-50 dark:text-zinc-400 dark:hover:bg-zinc-800/50'}`}>{x.name}</button>)}
          </div>
        ))}
      </nav>
      <div className="min-w-0 flex-1 overflow-y-auto p-6">
        <div className="flex items-center gap-2"><h1 className="text-xl font-semibold">{p.name}</h1><span className="badge">{p.category}</span></div>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{p.intent}</p>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="card h-80 overflow-hidden"><Board readOnly initialElements={elements} /></div>
          <div className="space-y-3">
            <div className="card p-4"><div className="label mb-1">Use it when</div><ul className="list-disc space-y-1 pl-5 text-sm">{p.whenToUse.map((w) => <li key={w}>{w}</li>)}</ul></div>
            <div className="card p-4"><div className="label mb-1">Pitfalls</div><ul className="list-disc space-y-1 pl-5 text-sm">{p.pitfalls.map((w) => <li key={w}>{w}</li>)}</ul></div>
          </div>
        </div>
        <div className="card mt-4 overflow-hidden">
          <div className="flex items-center gap-2 border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
            {(['python', 'java'] as const).map((l) => <button key={l} className={`btn h-7 ${lang === l ? 'bg-zinc-100 dark:bg-zinc-800' : 'text-zinc-500'}`} onClick={() => setLang(l)}>{l === 'python' ? 'Python' : 'Java'}</button>)}
            {lang === 'python' && <button className="btn-primary ml-auto h-7" onClick={async () => { setOut('Running…'); setOut((await runPython(p.code.python)).out); }}>Run example</button>}
          </div>
          <pre className="max-h-80 overflow-auto bg-zinc-950 p-3 font-mono text-[12px] text-zinc-100">{p.code[lang]}</pre>
          {out && <pre className="border-t border-zinc-800 bg-zinc-900 p-3 font-mono text-[12px] text-emerald-300">{out}</pre>}
        </div>
        <div className="card mt-4 p-4"><div className="label mb-3">Spot the pattern</div><Quiz quiz={p.identify.map((x) => ({ q: x.scenario, options: x.options, answer: x.answer, explain: x.explain }))} /></div>
      </div>
    </div>
  );
}

const dayIndex = () => Math.floor(Date.now() / 864e5);
export function dailyPicks(d = dayIndex()) {
  const lld = problems.filter((p) => p.kind === 'LLD'), hld = problems.filter((p) => p.kind === 'HLD');
  const allIdentify = patterns.flatMap((p) => p.identify.map((x) => ({ q: x.scenario, options: x.options, answer: x.answer, explain: x.explain })));
  return { lld: lld[d % lld.length], hld: hld[(d * 7) % hld.length], concept: conceptQuestions[(d * 13) % conceptQuestions.length], pattern: allIdentify[(d * 5) % allIdentify.length] };
}

export function Daily() {
  const [done, setDone] = useState<string[] | null>(null);
  const picks = dailyPicks();
  const complete = (item: string) => api('/daily/complete', { body: { item } }).then(() => setDone((d) => [...new Set([...(d ?? []), item])]));
  useEffect(() => {
    Promise.all([api('/daily'), api<any[]>('/attempts')]).then(([d, attempts]) => {
      setDone(d.done);
      const today = new Date().toISOString().slice(0, 10);
      for (const [item, slug] of [['lld', picks.lld.slug], ['hld', picks.hld.slug]]) {
        if (!d.done.includes(item) && attempts.some((a) => a.problem_slug === slug && a.submitted_at && new Date(a.submitted_at).toISOString().slice(0, 10) === today)) complete(item);
      }
    });
  }, []);
  if (!done) return <Spinner />;
  const Check = ({ k }: { k: string }) => <span className={`badge ${done.includes(k) ? '!bg-emerald-100 !text-emerald-700' : ''}`}>{done.includes(k) ? 'Done' : 'To do'}</span>;
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6 fade-in">
      <div><h1 className="text-xl font-semibold">Daily challenge</h1><p className="text-sm text-zinc-500">Four short exercises, new every day. Completing any of them keeps your streak alive.</p></div>
      {(['lld', 'hld'] as const).map((k) => (
        <div key={k} className="card flex items-center gap-4 p-4">
          <div className="min-w-0 flex-1"><div className="label">{k.toUpperCase()} question</div><div className="font-medium">{picks[k].title}</div><div className="text-xs text-zinc-500">{picks[k].summary}</div></div>
          <Check k={k} /><Link className="btn-primary" to={`/practice/${picks[k].slug}?mode=independent`}>Solve</Link>
        </div>
      ))}
      <div className="card p-4"><div className="mb-2 flex justify-between"><div className="label">Concept question</div><Check k="concept" /></div><Quiz quiz={[picks.concept]} onDone={(s) => s && complete('concept')} /></div>
      <div className="card p-4"><div className="mb-2 flex justify-between"><div className="label">Design pattern question</div><Check k="pattern" /></div><Quiz quiz={[picks.pattern]} onDone={(s) => s && complete('pattern')} /></div>
    </div>
  );
}
