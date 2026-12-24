import Anthropic from '@anthropic-ai/sdk';
import type { Problem } from '../shared/types';
import { DIMENSIONS } from '../shared/types';
import { problems } from '../shared/content';
import { describeGraph, type SceneGraph } from '../shared/scene';

const MODEL = 'claude-opus-5-6';
let client: Anthropic | null = null;
let aiDisabledReason = '';
try { client = new Anthropic(); } catch (e: any) { aiDisabledReason = e.message; }
// The constructor doesn't validate credentials; one free call does. Until it answers, calls fall back on error anyway.
// Fallback provider: OpenAI, when OPENAI_API_KEY is set and Claude has no working credentials.
const OPENAI_KEY = process.env.OPENAI_API_KEY;
const OPENAI_MODEL = process.env.OPENAI_MODEL ?? 'gpt-4o-mini';
let provider: 'claude' | 'openai' | null = client ? 'claude' : null;
async function tryOpenAI() {
  if (!OPENAI_KEY) return;
  const r = await fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${OPENAI_KEY}` } });
  if (r.ok) { provider = 'openai'; aiDisabledReason = ''; console.log(`Using OpenAI (${OPENAI_MODEL}) for the interviewer and evaluator.`); }
  else { aiDisabledReason += ` OpenAI key rejected (${r.status}).`; console.log(aiDisabledReason); }
}
client?.models.list({ limit: 1 }).catch((e: any) => {
  client = null; provider = null; aiDisabledReason = `No working Claude credentials (${e.status ?? e.message}). Using the offline evaluator.`; console.log(aiDisabledReason);
  tryOpenAI().catch((err) => console.log('OpenAI check failed:', err.message));
});
if (!client) tryOpenAI().catch((err) => console.log('OpenAI check failed:', err.message));
export const aiStatus = () => ({ enabled: !!provider, provider, reason: aiDisabledReason });

export interface Evaluation {
  overall: number;
  dimensions: { name: string; score: number; comment: string }[];
  strengths: string[]; weaknesses: string[]; missing: string[]; suggestions: string[]; followUps: string[];
  nextProblem: string;
  comparison: { missingComponents: string[]; unnecessary: string[]; incorrectRelationships: string[]; scalabilityLimits: string[]; alternatives: string[] };
  source: 'ai' | 'offline';
}

export interface Submission { problem: Problem; graph: SceneGraph; notes: string; code: string; transcript: { role: string; content: string }[]; mode: string; durationSec?: number }

const strArr = { type: 'array', items: { type: 'string' } };
const EVAL_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['overall', 'dimensions', 'strengths', 'weaknesses', 'missing', 'suggestions', 'followUps', 'nextProblem', 'comparison'],
  properties: {
    overall: { type: 'integer' },
    dimensions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'score', 'comment'], properties: { name: { type: 'string' }, score: { type: 'integer' }, comment: { type: 'string' } } } },
    strengths: strArr, weaknesses: strArr, missing: strArr, suggestions: strArr, followUps: strArr, nextProblem: { type: 'string' },
    comparison: { type: 'object', additionalProperties: false, required: ['missingComponents', 'unnecessary', 'incorrectRelationships', 'scalabilityLimits', 'alternatives'],
      properties: { missingComponents: strArr, unnecessary: strArr, incorrectRelationships: strArr, scalabilityLimits: strArr, alternatives: strArr } },
  },
};

function referenceText(p: Problem) {
  const name = new Map(p.reference.nodes.map((n) => [n.id, n.label.split('\n')[0]]));
  return [...p.reference.nodes.map((n) => `- ${n.label.replace(/\n/g, ' | ')}`), ...p.reference.edges.map((e) => `- ${name.get(e.from)} -> ${name.get(e.to)} [${e.label ?? ''}]`)].join('\n');
}

function candidateWork(s: Submission) {
  return `CANDIDATE WHITEBOARD (extracted from their diagram):\n${describeGraph(s.graph) || '(empty board)'}\n\nCANDIDATE NOTES:\n${s.notes || '(none)'}\n\nCANDIDATE CODE:\n${s.code || '(none)'}`;
}

async function callClaude(system: string, user: string, schema?: object, effort: 'low' | 'medium' | 'high' = 'medium') {
  if (provider === 'openai') return callOpenAI(system, user, schema);
  const res: any = await (client as any).beta.messages.create({
    model: MODEL, max_tokens: 16000, system,
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    output_config: { effort, ...(schema ? { format: { type: 'json_schema', schema } } : {}) },
    messages: [{ role: 'user', content: user }],
  });
  if (res.stop_reason !== 'end_turn') throw new Error(`model stopped: ${res.stop_reason}`);
  const text = res.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
  return schema ? JSON.parse(text) : text;
}

async function callOpenAI(system: string, user: string, schema?: object) {
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${OPENAI_KEY}` },
    body: JSON.stringify({ model: OPENAI_MODEL, messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      ...(schema ? { response_format: { type: 'json_schema', json_schema: { name: 'result', strict: true, schema } } } : {}) }),
  });
  if (!r.ok) throw new Error(`OpenAI ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const c = (await r.json()).choices?.[0];
  if (!c || c.finish_reason !== 'stop' || c.message.refusal) throw new Error(`OpenAI stopped: ${c?.finish_reason ?? 'no choice'}`);
  return schema ? JSON.parse(c.message.content) : c.message.content;
}

export async function evaluate(s: Submission): Promise<Evaluation> {
  if (provider) {
    try {
      const system = `You are a strict, fair staff-level interviewer grading a ${s.problem.kind} system design interview at a top product company. Grade ONLY what the candidate actually produced (diagram, notes, code, conversation). An empty or near-empty submission must score below 15. Never credit content that appears only in the reference. Scores: dimensions 0-10, overall 0-100. Use these dimension names where relevant: ${DIMENSIONS.join(', ')}. nextProblem must be one of these slugs: ${problems.filter((p) => p.kind === s.problem.kind).map((p) => p.slug).join(', ')}.`;
      const user = `PROBLEM: ${s.problem.title}\n${s.problem.statement}\n\nFUNCTIONAL:\n${s.problem.functional.map((f) => '- ' + f).join('\n')}\nNON-FUNCTIONAL:\n${s.problem.nonFunctional.map((f) => '- ' + f).join('\n')}\n\nREFERENCE DESIGN (for comparison only):\n${referenceText(s.problem)}\n\n${candidateWork(s)}\n\nINTERVIEW TRANSCRIPT:\n${s.transcript.map((m) => `${m.role}: ${m.content}`).join('\n') || '(none)'}\n\nMode: ${s.mode}. Time used: ${s.durationSec ?? '?'}s.\nGrade it. In comparison, list reference components the candidate lacks, things they added that add complexity without need, wrong relationships, scalability limits of their design, and alternative approaches.`;
      return { ...(await callClaude(system, user, EVAL_SCHEMA, 'high')), source: 'ai' };
    } catch (e) { console.warn('AI evaluation failed, using offline evaluator:', (e as Error).message); }
  }
  return offlineEvaluate(s);
}

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
const squash = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, '');

export function offlineEvaluate(s: Submission): Evaluation {
  const corpus = norm([describeGraph(s.graph), s.notes, s.code, s.transcript.filter((m) => m.role === 'user').map((m) => m.content).join(' ')].join(' '));
  const sq = squash(corpus);
  const has = (k: string) => corpus.includes(norm(k).trim()) || sq.includes(squash(k));

  // Rubric coverage per dimension.
  const dims = new Map<string, { hit: number; total: number; missing: string[]; unhit: string[] }>();
  for (const r of s.problem.rubric) {
    const d = dims.get(r.dimension) ?? { hit: 0, total: 0, missing: [], unhit: [] };
    const hits = r.keywords.filter(has).length;
    d.unhit.push(...r.keywords.filter((k) => !has(k)).slice(0, 2));
    d.hit += Math.min(1, hits / Math.max(1, Math.ceil(r.keywords.length / 3))); // ~1/3 of keywords = full marks
    d.total += 1;
    if (!hits) d.missing.push(r.keywords.slice(0, 3).join(' / '));
    dims.set(r.dimension, d);
  }

  // Reference components vs candidate nodes.
  const userNames = s.graph.nodes.map((n) => squash(n.label.split('\n')[0]));
  const refName = (l: string) => l.split('\n')[0].replace(/\(.*\)/, '').trim();
  const matches = (ref: string) => { const r = squash(refName(ref)); return r.length > 1 && (userNames.some((u) => u.includes(r) || (u.length > 3 && r.includes(u))) || sq.includes(r)); };
  const refNodes = s.problem.reference.nodes;
  const missingComponents = refNodes.filter((n) => !matches(n.label)).map((n) => refName(n.label));
  const present = new Set(refNodes.filter((n) => matches(n.label)).map((n) => n.id));

  const userEdgeSet = new Set(s.graph.edges.map((e) => {
    const a = s.graph.nodes.find((n) => n.id === e.from)?.label ?? '', b = s.graph.nodes.find((n) => n.id === e.to)?.label ?? '';
    return squash(a.split('\n')[0]) + '>' + squash(b.split('\n')[0]);
  }));
  const refLabel = new Map(refNodes.map((n) => [n.id, refName(n.label)]));
  const incorrectRelationships = s.problem.reference.edges
    .filter((e) => present.has(e.from) && present.has(e.to))
    .filter((e) => { const a = squash(refLabel.get(e.from)!), b = squash(refLabel.get(e.to)!); return ![...userEdgeSet].some((k) => { const [x, y] = k.split('>'); return (x.includes(a) || a.includes(x)) && (y.includes(b) || b.includes(y)) || (x.includes(b) || b.includes(x)) && (y.includes(a) || a.includes(y)); }); })
    .map((e) => `No connection between ${refLabel.get(e.from)} and ${refLabel.get(e.to)} (${e.label ?? 'relationship'})`);

  const componentScore = refNodes.length ? present.size / refNodes.length : 0;
  const dimensions = [...dims].map(([name, d]) => {
    const score = Math.round((d.hit / d.total) * 10);
    return { name, score, comment: d.missing.length ? `Not addressed: ${d.missing.join('; ')}` : score >= 8 ? 'Covered the key ideas.' : `Partly covered. Go deeper on: ${d.unhit.slice(0, 4).join(', ')}` };
  });
  const notesWords = s.notes.trim().split(/\s+/).filter(Boolean).length;
  dimensions.push({ name: 'Communication', score: Math.min(10, Math.round(notesWords / 25 + s.transcript.filter((m) => m.role === 'user').length * 2)), comment: notesWords < 250 ? 'Explain more of your reasoning: write assumptions and trade-offs in the notes and answer the interviewer.' : 'Reasoning is written down.' });
  const avgDim = dimensions.reduce((a, d) => a + d.score, 0) / Math.max(1, dimensions.length);
  const overall = Math.round((avgDim * 10) * 0.6 + componentScore * 100 * 0.4);

  const sorted = [...dimensions].sort((a, b) => a.score - b.score);
  const weakest = sorted[0]?.name;
  const nextProblem = problems.find((p) => p.kind === s.problem.kind && p.slug !== s.problem.slug && p.rubric.some((r) => r.dimension === weakest))?.slug ?? s.problem.next[0];
  const unnecessary = s.graph.nodes.length > refNodes.length * 1.6 ? [`${s.graph.nodes.length} components vs ${refNodes.length} in the reference; check each one earns its place.`] : [];

  return {
    overall: s.graph.nodes.length + notesWords + s.code.length === 0 ? 0 : overall,
    dimensions,
    strengths: dimensions.filter((d) => d.score >= 7).map((d) => `Strong ${d.name.toLowerCase()}`),
    weaknesses: dimensions.filter((d) => d.score <= 4).map((d) => `${d.name}: ${d.comment}`),
    missing: missingComponents.map((m) => `${m} is missing from your design`),
    suggestions: [
      ...sorted.slice(0, 3).filter((d) => d.score < 7).map((d) => `Strengthen ${d.name.toLowerCase()}: ${d.comment}`),
      ...(missingComponents.length ? [`Consider adding: ${missingComponents.slice(0, 5).join(', ')}`] : []),
    ],
    followUps: s.problem.followUps.slice(0, 4),
    nextProblem,
    comparison: { missingComponents, unnecessary, incorrectRelationships, scalabilityLimits: s.problem.kind === 'HLD' ? s.problem.rubric.filter((r) => r.dimension === 'Scalability' && !r.keywords.some(has)).map((r) => `No ${r.keywords.slice(0, 3).join(' / ')} - limits horizontal scale`) : [], alternatives: [] },
    source: 'offline',
  };
}

export async function interviewerReply(problem: Problem, graph: SceneGraph, notes: string, messages: { role: 'user' | 'assistant'; content: string }[]): Promise<{ reply: string; source: 'ai' | 'offline' }> {
  if (provider) {
    try {
      const system = `You are a senior interviewer running a live ${problem.kind} design interview for "${problem.title}". Behave like a real interviewer: one or two short questions per turn, never give away the solution. Ask clarifying questions early, challenge design decisions, ask why a pattern or technology was chosen, point at missing requirements, probe scalability, concurrency and trade-offs, and introduce follow-up scenarios once the base design is in place. Base questions on what is actually on their whiteboard and notes right now. Probes you may draw from: ${problem.followUps.join(' | ')}`;
      const convo = messages.map((m) => `${m.role === 'user' ? 'Candidate' : 'Interviewer'}: ${m.content}`).join('\n');
      const user = `PROBLEM:\n${problem.statement}\n\n${candidateWork({ problem, graph, notes, code: '', transcript: [], mode: '' })}\n\nCONVERSATION SO FAR:\n${convo || '(interview just started)'}\n\nWrite the interviewer's next turn only.`;
      return { reply: await callClaude(system, user, undefined, 'low'), source: 'ai' };
    } catch (e) { console.warn('AI interviewer failed, using offline:', (e as Error).message); }
  }
  return { reply: offlineInterviewer(problem, graph, notes, messages), source: 'offline' };
}

export function offlineInterviewer(problem: Problem, graph: SceneGraph, notes: string, messages: { role: string; content: string }[]) {
  const asked = new Set(messages.filter((m) => m.role === 'assistant').map((m) => m.content));
  const turn = messages.filter((m) => m.role === 'assistant').length;
  const pool: string[] = [];
  if (graph.nodes.length === 0 && turn === 0) pool.push(`Before drawing anything: what clarifying questions would you ask about "${problem.title}"? Which requirements are in scope?`);
  const ev = offlineEvaluate({ problem, graph, notes, code: '', transcript: messages, mode: '' });
  const weak = ev.dimensions.filter((d) => d.score <= 4 && d.name !== 'Communication');
  if (graph.nodes.length > 0 && ev.comparison.missingComponents.length) pool.push(`I see ${graph.nodes.slice(0, 3).map((n) => n.label.split('\n')[0]).join(', ')} on your board. How does your design handle what a ${ev.comparison.missingComponents[0]} would normally be responsible for?`);
  for (const d of weak) pool.push(`Let's talk about ${d.name.toLowerCase()}. ${d.comment.replace('Not addressed: ', 'How would you approach ')}?`);
  pool.push(...problem.followUps);
  return pool.find((q) => !asked.has(q)) ?? 'Walk me through the end-to-end flow of the most important request once more, and tell me where it would break first under 10x load.';
}

export async function gradeFreeform(question: string, answer: string, keywords: string[]): Promise<{ score: number; feedback: string; source: 'ai' | 'offline' }> {
  if (provider) {
    try {
      const r = await callClaude('You grade short system-design answers. Score 0-10. Be concrete about what is missing.', `QUESTION:\n${question}\n\nEXPECTED IDEAS (not exhaustive): ${keywords.join(', ')}\n\nANSWER:\n${answer}`, { type: 'object', additionalProperties: false, required: ['score', 'feedback'], properties: { score: { type: 'integer' }, feedback: { type: 'string' } } }, 'low');
      return { ...r, source: 'ai' };
    } catch (e) { console.warn('AI grading failed:', (e as Error).message); }
  }
  const a = norm(answer), hit = keywords.filter((k) => a.includes(norm(k).trim()));
  const missed = keywords.filter((k) => !hit.includes(k));
  return { score: Math.min(10, Math.round((hit.length / Math.max(1, Math.min(4, Math.ceil(keywords.length / 2)))) * 10)), feedback: hit.length ? `You covered: ${hit.join(', ')}.${missed.length ? ` Also consider: ${missed.slice(0, 6).join(', ')}.` : ''}` : `Expected ideas such as: ${keywords.slice(0, 6).join(', ')}.`, source: 'offline' };
}
