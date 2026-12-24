import type { Incident } from './types';

export type RunEvent = { type: 'open' | 'action'; id: string };
export interface RunState { minute: number; opened: string[]; actions: string[]; mitigatedAt: number | null; failed: number; rate: number }
export interface RunSubmission { events: RunEvent[]; severity: string; rootCause: number; evidence: string[]; postmortem: string }
export interface RunReport {
  score: number; minutes: number; failed: number; mitigatedAt: number | null;
  parts: { name: string; score: number; max: number; note: string }[];
  coveredPoints: string[]; missedPoints: string[];
}

const RATE = { mitigates: 0, partial: 0.5, none: 1, worsens: 1.5 } as const;

/** Replays the player's events: each query/action costs simulated minutes, and customers fail at the current rate meanwhile. */
export function replay(inc: Incident, events: RunEvent[]): RunState {
  const s: RunState = { minute: 0, opened: [], actions: [], mitigatedAt: null, failed: 0, rate: inc.failingPerMin };
  for (const e of events) {
    if (e.type === 'open') {
      const src = inc.sources.find((x) => x.id === e.id);
      if (!src || s.opened.includes(e.id)) continue;
      advance(s, src.cost); s.opened.push(e.id);
    } else {
      const a = inc.actions.find((x) => x.id === e.id);
      if (!a || s.actions.includes(e.id)) continue;
      advance(s, a.cost); s.actions.push(e.id);
      if (s.mitigatedAt === null) {
        s.rate = a.effect === 'mitigates' ? 0 : Math.round(s.rate * RATE[a.effect]);
        if (a.effect === 'mitigates') s.mitigatedAt = s.minute;
      }
    }
  }
  return s;
}
const advance = (s: RunState, m: number) => { s.minute += m; s.failed += s.rate * m; };

const words = (t: string) => t.toLowerCase().match(/[a-z0-9]+/g) ?? [];
/** A key point counts when most of its meaningful words appear in the postmortem. */
export function coversPoint(text: string, point: string) {
  const have = new Set(words(text)), want = words(point).filter((w) => w.length > 3);
  if (!want.length) return false;
  const hit = want.filter((w) => have.has(w) || [...have].some((h) => h.length > 4 && (h.startsWith(w.slice(0, 5)) || w.startsWith(h.slice(0, 5))))).length;
  return hit / want.length >= 0.6;
}

export function scoreRun(inc: Incident, sub: RunSubmission): RunReport {
  const s = replay(inc, sub.events);
  const sev = ['SEV1', 'SEV2', 'SEV3'];
  const sevOff = Math.abs(sev.indexOf(sub.severity) - sev.indexOf(inc.severity.answer));
  const sevScore = sub.severity === inc.severity.answer ? 15 : sevOff === 1 && sev.includes(sub.severity) ? 5 : 0;
  // Mitigation: full marks inside 15 simulated minutes, falling to 10 at 60, minus a little for each harmful or useless move.
  const base = s.mitigatedAt === null ? 0 : Math.round(s.mitigatedAt <= 15 ? 35 : Math.max(10, 35 - ((s.mitigatedAt - 15) * 25) / 45));
  const taken = s.actions.map((id) => inc.actions.find((a) => a.id === id)!);
  const penalty = taken.filter((a) => a.effect === 'worsens').length * 5 + taken.filter((a) => a.effect === 'none').length * 2;
  const mitScore = Math.max(0, base - penalty);
  const rcScore = sub.rootCause === inc.rootCause.answer ? 20 : 0;
  const good = sub.evidence.filter((e) => inc.rootCause.evidence.includes(e)).length, bad = sub.evidence.length - good;
  const evScore = Math.max(0, Math.round((10 * (good - bad)) / inc.rootCause.evidence.length));
  const covered = inc.postmortem.keyPoints.filter((p) => coversPoint(sub.postmortem, p));
  const pmScore = Math.round((20 * covered.length) / inc.postmortem.keyPoints.length);
  const parts = [
    { name: 'Severity', score: sevScore, max: 15, note: sevScore === 15 ? `${inc.severity.answer} was right.` : `Expected ${inc.severity.answer}. ${inc.severity.explain}` },
    { name: 'Mitigation', score: mitScore, max: 35, note: s.mitigatedAt === null ? 'Impact was never stopped.' : `Stopped the impact at T+${s.mitigatedAt}m${penalty ? `; −${penalty} for moves that did not help or made it worse` : ''}.` },
    { name: 'Root cause', score: rcScore, max: 20, note: rcScore ? 'Correct root cause.' : `It was: ${inc.rootCause.options[inc.rootCause.answer]}.` },
    { name: 'Evidence', score: evScore, max: 10, note: `${good} of ${inc.rootCause.evidence.length} decisive sources cited${bad ? `, ${bad} that do not prove it` : ''}.` },
    { name: 'Postmortem', score: pmScore, max: 20, note: `${covered.length} of ${inc.postmortem.keyPoints.length} key points covered.` },
  ];
  return { score: Math.min(100, parts.reduce((t, p) => t + p.score, 0)), minutes: s.minute, failed: s.failed, mitigatedAt: s.mitigatedAt, parts, coveredPoints: covered, missedPoints: inc.postmortem.keyPoints.filter((p) => !covered.includes(p)) };
}
