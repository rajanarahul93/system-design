// Run: npm test. Checks the logic that grading depends on.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractGraph } from '../shared/scene';
import { parseUml, umlToCode, diffUmlCode } from '../shared/uml';
import { offlineEvaluate } from './ai';
import { problemBySlug, problems } from '../shared/content';
import { runCode, dockerAvailable } from './exec';
import { courses, courseChapters } from '../shared/data/courses';
import { COMPONENTS } from '../shared/components';
import { planItems, schedule } from '../shared/roadmap';
import { incidents } from '../shared/data/incidents';
import { scoreRun, replay } from '../shared/incident';
import { readMinutes } from '../shared/data/courses';

const rect = (id: string, x: number, y: number, text: string) => [
  { id, type: 'rectangle', x, y, width: 200, height: 100, version: 1 },
  { id: id + '-t', type: 'text', x: x + 10, y: y + 10, text, containerId: id, version: 1 },
];
// Bound arrow, plus an unbound arrow that merely ends near a box.
const scene = [
  ...rect('a', 0, 0, 'ParkingLot\n- floors: List<Floor>\n+ park(vehicle): Ticket'),
  ...rect('b', 400, 0, 'ParkingFloor\n+ findSpot(type)'),
  ...rect('c', 400, 300, '«interface»\nPricingStrategy\n+ price(ticket): int'),
  ...rect('d', 0, 300, 'HourlyPricing\n+ price(ticket): int'),
  { id: 'e1', type: 'arrow', x: 200, y: 50, points: [[0, 0], [200, 0]], startBinding: { elementId: 'a' }, endBinding: { elementId: 'b' }, version: 1 },
  { id: 'e2', type: 'arrow', x: 200, y: 350, points: [[0, 0], [190, 5]], version: 1 },
  { id: 'e2-t', type: 'text', x: 0, y: 0, text: 'implements', containerId: 'e2', version: 1 },
  { id: 'gone', type: 'rectangle', x: 900, y: 900, width: 10, height: 10, isDeleted: true, version: 2 },
];

const g = extractGraph(scene);
assert.equal(g.nodes.length, 4, 'deleted elements are ignored');
assert.equal(g.edges.length, 2, 'bound and nearby-unbound arrows both become edges');
assert.deepEqual(g.edges.find((e) => e.label === 'implements'), { from: 'd', to: 'c', label: 'implements' });

const classes = parseUml(g);
assert.deepEqual(classes.map((c) => c.name).sort(), ['HourlyPricing', 'ParkingFloor', 'ParkingLot', 'PricingStrategy']);
assert.deepEqual(classes.find((c) => c.name === 'HourlyPricing')!.interfaces, ['PricingStrategy']);
assert.equal(classes.find((c) => c.name === 'PricingStrategy')!.stereotype, 'interface');

// Generated Python must actually run, with the interface defined before its implementer.
const py = umlToCode(classes, 'python');
const dir = mkdtempSync(join(tmpdir(), 'dd-'));
writeFileSync(join(dir, 'gen.py'), py + '\nParkingLot(); HourlyPricing\nprint("ok")\n');
assert.equal(execFileSync('python3', ['-I', join(dir, 'gen.py')]).toString().trim(), 'ok');
assert.deepEqual(diffUmlCode(classes, 'class ParkingLot: pass\nclass Extra: pass').missingInDiagram, ['Extra']);

// Offline evaluator: grades what was drawn, not that the user clicked through.
const p = problemBySlug.get('parking-lot')!;
const base = { problem: p, code: '', transcript: [], mode: 'independent' };
const empty = offlineEvaluate({ ...base, graph: extractGraph([]), notes: '' });
assert.equal(empty.overall, 0, 'empty submission scores 0');
const weak = offlineEvaluate({ ...base, graph: g, notes: '' });
const refScene = p.reference.nodes.flatMap((n, i) => rect(n.id, (i % 4) * 300, Math.floor(i / 4) * 200, n.label));
const strong = offlineEvaluate({ ...base, graph: extractGraph(refScene), notes: p.rubric.flatMap((r) => r.keywords).join(' ') + ' '.repeat(10) + 'assumptions trade-offs '.repeat(40) });
assert.ok(strong.overall > weak.overall && weak.overall > 0, `strong ${strong.overall} > weak ${weak.overall} > 0`);
assert.ok(strong.comparison.missingComponents.length < weak.comparison.missingComponents.length);

// Content integrity: every problem is renderable and every slug reference resolves.
for (const q of problems) {
  const ids = new Set(q.reference.nodes.map((n) => n.id));
  assert.ok(q.reference.edges.every((e) => ids.has(e.from) && ids.has(e.to)), `${q.slug}: edges point at real nodes`);
  assert.ok(q.next.every((s) => problemBySlug.has(s)), `${q.slug}: next slugs exist`);
  assert.ok(q.rubric.length && q.hints.length && q.followUps.length, `${q.slug}: has rubric, hints, follow-ups`);
}
// Java/C++ sandbox: only when Docker is running.
if (await dockerAvailable()) {
  const pl = problemBySlug.get('parking-lot')!.code!;
  for (const [lang, code] of [['java', pl.java], ['cpp', pl.cpp]]) assert.equal((await runCode(lang, code)).exitCode, 0, `${lang} starter runs in sandbox`);
  assert.match((await runCode('cpp', '#include <cstdio>\nint main(){ puts(fopen("/etc/x","w") ? "rw" : "ro"); }')).stdout, /ro/, 'sandbox root is read-only');
} else console.log('(docker not running: sandbox checks skipped)');
// Courses: every chapter is complete, its diagram is drawable and its links resolve.
{
  const seen = new Set<string>(), keys = new Set<string>();
  for (const c of courses) for (const ch of courseChapters(c)) {
    assert(!seen.has(ch.slug), `duplicate chapter slug ${ch.slug}`); seen.add(ch.slug);
    const k = ch.progressKey.join('#'); assert(!keys.has(k), `duplicate progress key ${k}`); keys.add(k);
    assert(ch.title && ch.subtitle && ['L1', 'L2', 'L3'].includes(ch.level), `chapter meta ${ch.slug}`);
    assert(/^## /m.test(ch.body) && ch.body.split(/\s+/).length > 250, `chapter body ${ch.slug}`);
    for (const q of ch.quiz) assert(q.options.length >= 2 && q.answer >= 0 && q.answer < q.options.length && q.explain, `quiz in ${ch.slug}`);
    for (const s of ch.practice ?? []) assert(problemBySlug.has(s), `unknown practice slug ${s} in ${ch.slug}`);
    if (ch.diagram) {
      const ids = new Set(ch.diagram.nodes.map((n) => n.id));
      assert(ids.size === ch.diagram.nodes.length && ids.size >= 2, `diagram nodes ${ch.slug}`);
      for (const n of ch.diagram.nodes) assert(!n.kind || n.kind in COMPONENTS || ['class', 'interface', 'enum'].includes(n.kind), `node kind ${n.kind} in ${ch.slug}`);
      for (const e of ch.diagram.edges) assert(ids.has(e.from) && ids.has(e.to), `dangling edge ${e.from}->${e.to} in ${ch.slug}`);
    }
  }
  for (const c of courses) for (const m of c.modules) for (const s of m.problems ?? []) assert(problemBySlug.has(s), `unknown case study ${s}`);
}

// Roadmap: level filter, no duplicates, weekly budget respected, dates advance by 7 days.
{
  const input = { track: 'both' as const, level: 'L1' as const, hoursPerWeek: 4, start: '2026-01-05' };
  const items = planItems(courses, input, readMinutes);
  assert(items.length && items.every((it) => it.type !== 'chapter' || it.chapter.level === 'L1'), 'roadmap keeps only L1 chapters');
  const keys = items.map((it) => (it.type === 'chapter' ? it.chapter.slug : it.slug));
  assert.equal(new Set(keys).size, keys.length, 'roadmap has no duplicate items');
  const weeks = schedule(items, input);
  assert(weeks.every((w) => w.minutes <= 240 || w.items.length === 1), 'weeks fit the hours budget');
  assert.equal(weeks[1]?.start, '2026-01-12', 'second week starts 7 days later');
  assert(planItems(courses, { ...input, level: 'L3' }, readMinutes).length > items.length, 'higher level adds chapters');
}

// Incident lab: every scenario is well formed, an ideal run scores high and a careless one low.
for (const inc of incidents) {
  const ids = new Set(inc.sources.map((x) => x.id));
  assert.equal(ids.size, inc.sources.length, `${inc.slug}: unique source ids`);
  for (const src of inc.sources) for (const se of src.series ?? []) assert.equal(se.points.length, 30, `${inc.slug}/${src.id}: 30 points`);
  assert(inc.rootCause.evidence.every((e) => ids.has(e)), `${inc.slug}: evidence ids exist`);
  const fix = inc.actions.find((a) => a.effect === 'mitigates'); assert(fix, `${inc.slug}: has a fix`);
  const ideal = scoreRun(inc, { events: [...inc.rootCause.evidence.map((id) => ({ type: 'open' as const, id })), { type: 'action', id: fix!.id }], severity: inc.severity.answer, rootCause: inc.rootCause.answer, evidence: inc.rootCause.evidence, postmortem: inc.postmortem.model });
  assert(ideal.score >= 85, `${inc.slug}: ideal run scores ${ideal.score}`);
  const worse = inc.actions.find((a) => a.effect === 'worsens')!;
  const sloppy = scoreRun(inc, { events: [{ type: 'action', id: worse.id }], severity: 'SEV3' === inc.severity.answer ? 'SEV1' : 'SEV3', rootCause: (inc.rootCause.answer + 1) % 4, evidence: [], postmortem: 'it broke' });
  assert(sloppy.score < 20 && sloppy.mitigatedAt === null, `${inc.slug}: careless run scores ${sloppy.score}`);
  assert(replay(inc, [{ type: 'action', id: worse.id }]).failed > worse.cost * inc.failingPerMin * 0.99, `${inc.slug}: customers keep failing until mitigated`);
}

console.log(`selftest ok — ${problems.length} problems; strong=${strong.overall} weak=${weak.overall} empty=${empty.overall}`);
