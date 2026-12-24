import type { Chapter, Course, CourseModule, Level } from './types';

export interface PlanInput { track: 'hld' | 'lld' | 'both'; level: Level; hoursPerWeek: number; start: string /* YYYY-MM-DD */ }
export type PlanItem = { type: 'chapter'; course: Course['slug']; module: string; chapter: Chapter; minutes: number } | { type: 'problem'; course: Course['slug']; module: string; slug: string; minutes: number };
export interface PlanWeek { index: number; start: string; end: string; items: PlanItem[]; minutes: number }

const RANK: Record<Level, number> = { L1: 1, L2: 2, L3: 3 };
export const PROBLEM_MINUTES = 60;
const QUIZ_MINUTES = 5;

/** Ordered study items: each module's chapters up to the target level, then up to two of its practice problems. Both tracks alternate modules. */
export function planItems(courses: Course[], input: PlanInput, readMinutes: (c: Chapter) => number): PlanItem[] {
  const pick = (c: Course) => c.modules.map((m) => moduleItems(c, m, input.level, readMinutes)).filter((x) => x.length);
  const tracks = courses.filter((c) => input.track === 'both' || c.slug === input.track).map(pick);
  const out: PlanItem[] = [], seen = new Set<string>();
  for (let i = 0; i < Math.max(0, ...tracks.map((t) => t.length)); i++) for (const t of tracks) for (const it of t[i] ?? []) {
    const key = it.type === 'chapter' ? `c:${it.chapter.slug}` : `p:${it.slug}`;
    if (!seen.has(key)) { seen.add(key); out.push(it); }
  }
  return out;
}

function moduleItems(c: Course, m: CourseModule, level: Level, readMinutes: (c: Chapter) => number): PlanItem[] {
  const chapters = m.chapters.filter((ch) => RANK[ch.level] <= RANK[level]);
  const items: PlanItem[] = chapters.map((ch) => ({ type: 'chapter', course: c.slug, module: m.title, chapter: ch, minutes: readMinutes(ch) + (ch.quiz.length ? QUIZ_MINUTES : 0) }));
  const problems = m.problems ?? [...new Set(chapters.flatMap((ch) => ch.practice ?? []))].slice(0, 2);
  for (const slug of problems) items.push({ type: 'problem', course: c.slug, module: m.title, slug, minutes: PROBLEM_MINUTES });
  return items;
}

const addDays = (iso: string, d: number) => { const t = new Date(iso + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };

/** Packs items into weeks of `hoursPerWeek`, in order. An item longer than a whole week still gets a week of its own. */
export function schedule(items: PlanItem[], input: PlanInput): PlanWeek[] {
  const budget = Math.max(1, input.hoursPerWeek) * 60;
  const weeks: PlanWeek[] = [];
  for (const it of items) {
    let w = weeks[weeks.length - 1];
    if (!w || (w.minutes + it.minutes > budget && w.items.length)) {
      const index = weeks.length;
      w = { index, start: addDays(input.start, index * 7), end: addDays(input.start, index * 7 + 6), items: [], minutes: 0 };
      weeks.push(w);
    }
    w.items.push(it); w.minutes += it.minutes;
  }
  return weeks;
}
