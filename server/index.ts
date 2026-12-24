import express, { type Request, type Response, type NextFunction } from 'express';
import { createServer } from 'node:http';
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { WebSocketServer, WebSocket } from 'ws';
import { db, now } from './db';
import { problemBySlug, problems } from '../shared/content';
import type { Problem } from '../shared/types';
import { flawedArchitectures, whatIfScenarios } from '../shared/data/challenges';
import { extractGraph } from '../shared/scene';
import { evaluate, interviewerReply, gradeFreeform, aiStatus } from './ai';
import { runCode, dockerAvailable } from './exec';
import { incidentBySlug } from '../shared/data/incidents';
import { scoreRun } from '../shared/incident';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '8mb' })); // scenes with images can be large

// ---------- auth ----------
type U = { id: number; email: string; name: string; settings: string };
declare module 'express-serve-static-core' { interface Request { user?: U } }
const SESSION_DAYS = 30;
const cookie = (req: Request, name: string) => req.headers.cookie?.split(';').map((c) => c.trim().split('=')).find(([k]) => k === name)?.[1];
const userFromToken = (token?: string): U | undefined => token ? db.prepare('SELECT u.id, u.email, u.name, u.settings FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?').get(token, now()) as U | undefined : undefined;
app.use((req, _res, next) => { req.user = userFromToken(cookie(req, 'sid')); next(); });
const auth = (req: Request, res: Response, next: NextFunction) => req.user ? next() : res.status(401).json({ error: 'Not signed in' });
async function hash(pw: string) { const salt = randomBytes(16); return `${salt.toString('hex')}:${(await scrypt(pw, salt, 64)).toString('hex')}`; }
async function verify(pw: string, stored: string) { const [s, h] = stored.split(':'); const a = await scrypt(pw, Buffer.from(s, 'hex'), 64); return timingSafeEqual(a, Buffer.from(h, 'hex')); }
function startSession(res: Response, userId: number) {
  const token = randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(token, userId, now() + SESSION_DAYS * 864e5);
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
}
const publicUser = (u: U) => ({ id: u.id, email: u.email, name: u.name, settings: JSON.parse(u.settings) });
const loginFails = new Map<string, { n: number; until: number }>(); // shortcut: in-memory throttle, resets on restart; move to Redis if multi-instance

app.post('/api/auth/register', async (req, res) => {
  const { email, name, password } = req.body ?? {};
  if (typeof email !== 'string' || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return res.status(400).json({ error: 'Enter a valid email' });
  if (typeof name !== 'string' || !name.trim() || name.length > 80) return res.status(400).json({ error: 'Enter your name' });
  if (typeof password !== 'string' || password.length < 8 || password.length > 200) return res.status(400).json({ error: 'Password must be at least 8 characters' });
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email.toLowerCase())) return res.status(409).json({ error: 'An account with this email exists' });
  const r = db.prepare('INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)').run(email.toLowerCase(), name.trim(), await hash(password), now());
  startSession(res, Number(r.lastInsertRowid));
  res.json(publicUser(db.prepare('SELECT id, email, name, settings FROM users WHERE id = ?').get(r.lastInsertRowid) as U));
});
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') return res.status(400).json({ error: 'Email and password required' });
  const key = `${email.toLowerCase()}|${req.ip}`, f = loginFails.get(key);
  if (f && f.n >= 5 && f.until > now()) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase()) as (U & { password_hash: string }) | undefined;
  if (!u || !(await verify(password, u.password_hash))) {
    loginFails.set(key, { n: (f?.n ?? 0) + 1, until: now() + 5 * 60e3 });
    return res.status(401).json({ error: 'Wrong email or password' });
  }
  loginFails.delete(key);
  startSession(res, u.id);
  res.json(publicUser(u));
});
app.post('/api/auth/logout', (req, res) => {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(cookie(req, 'sid') ?? '');
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
  res.json({ ok: true });
});
app.get('/api/me', (req, res) => req.user ? res.json(publicUser(req.user)) : res.status(401).json({ error: 'Not signed in' }));
app.put('/api/me', auth, (req, res) => {
  const { name, settings } = req.body ?? {};
  if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.length > 80)) return res.status(400).json({ error: 'Invalid name' });
  if (settings !== undefined && (typeof settings !== 'object' || JSON.stringify(settings).length > 10_000)) return res.status(400).json({ error: 'Invalid settings' });
  db.prepare('UPDATE users SET name = COALESCE(?, name), settings = COALESCE(?, settings) WHERE id = ?').run(name?.trim() ?? null, settings ? JSON.stringify({ ...JSON.parse(req.user!.settings), ...settings }) : null, req.user!.id);
  res.json(publicUser(db.prepare('SELECT id, email, name, settings FROM users WHERE id = ?').get(req.user!.id) as U));
});
app.put('/api/me/password', auth, async (req, res) => {
  const { current, next } = req.body ?? {};
  const u = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as { password_hash: string };
  if (typeof current !== 'string' || !(await verify(current, u.password_hash))) return res.status(401).json({ error: 'Current password is wrong' });
  if (typeof next !== 'string' || next.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters' });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hash(next), req.user!.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(req.user!.id, cookie(req, 'sid'));
  res.json({ ok: true });
});

// ---------- problems (built-in + the user's own) ----------
function customToProblem(id: number, d: any): Problem {
  const kw: string[] = (d.keywords ?? []).map((k: string) => k.toLowerCase());
  return {
    slug: `custom-${id}`, kind: d.kind === 'HLD' ? 'HLD' : 'LLD', title: d.title, difficulty: d.difficulty ?? 'Medium', tags: d.tags ?? [], companies: d.companies ?? [], summary: d.summary ?? '',
    statement: d.statement ?? '', functional: d.functional ?? [], nonFunctional: d.nonFunctional ?? [], clarifyingQuestions: [], hints: d.hints ?? [], sections: d.answer ? [{ title: 'Your answer', body: d.answer }] : [],
    reference: { nodes: [], edges: [] }, rubric: kw.length ? [{ dimension: 'Requirement coverage', keywords: kw }] : [], followUps: d.followUps ?? [], next: [],
  };
}
function getProblem(slug: string, userId: number): Problem | undefined {
  if (slug.startsWith('custom-')) {
    const row = db.prepare('SELECT id, data FROM custom_problems WHERE id = ? AND user_id = ?').get(Number(slug.slice(7)), userId) as { id: number; data: string } | undefined;
    return row && customToProblem(row.id, JSON.parse(row.data));
  }
  return problemBySlug.get(slug);
}
const strList = (v: unknown) => Array.isArray(v) ? v.filter((x) => typeof x === 'string').map((x) => x.slice(0, 500)).slice(0, 50) : [];
app.get('/api/custom-problems', auth, (req, res) => {
  res.json((db.prepare('SELECT id, data FROM custom_problems WHERE user_id = ? ORDER BY id DESC').all(req.user!.id) as any[]).map((r) => customToProblem(r.id, JSON.parse(r.data))));
});
function customData(b: any) {
  return { title: b.title.slice(0, 120), kind: b.kind === 'HLD' ? 'HLD' : 'LLD', difficulty: ['Easy', 'Medium', 'Hard'].includes(b.difficulty) ? b.difficulty : 'Medium',
    summary: String(b.summary ?? '').slice(0, 300), statement: String(b.statement ?? '').slice(0, 10_000), functional: strList(b.functional), nonFunctional: strList(b.nonFunctional),
    hints: strList(b.hints), followUps: strList(b.followUps), keywords: strList(b.keywords), tags: strList(b.tags),
    companies: strList(b.companies).map((c) => c.trim()).filter(Boolean).slice(0, 30), answer: String(b.answer ?? '').slice(0, 50_000) };
}
app.post('/api/custom-problems', auth, (req, res) => {
  if (typeof req.body?.title !== 'string' || !req.body.title.trim()) return res.status(400).json({ error: 'Title is required' });
  const data = customData(req.body);
  const r = db.prepare('INSERT INTO custom_problems (user_id, data, created_at) VALUES (?, ?, ?)').run(req.user!.id, JSON.stringify(data), now());
  res.json(customToProblem(Number(r.lastInsertRowid), data));
});
app.put('/api/custom-problems/:id', auth, (req, res) => {
  if (typeof req.body?.title !== 'string' || !req.body.title.trim()) return res.status(400).json({ error: 'Title is required' });
  const data = customData(req.body);
  const r = db.prepare('UPDATE custom_problems SET data = ? WHERE id = ? AND user_id = ?').run(JSON.stringify(data), Number(req.params.id), req.user!.id);
  r.changes ? res.json(customToProblem(Number(req.params.id), data)) : res.status(404).json({ error: 'Question not found' });
});
app.delete('/api/custom-problems/:id', auth, (req, res) => { db.prepare('DELETE FROM custom_problems WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id); res.json({ ok: true }); });

// ---------- boards ----------
type Board = { id: number; user_id: number; problem_slug: string | null; title: string; mode: string; scene: string; share_token: string | null; is_public: number; collab: number; created_at: number; updated_at: number };
const ownBoard = (id: unknown, userId: number) => db.prepare('SELECT * FROM boards WHERE id = ? AND user_id = ?').get(Number(id), userId) as Board | undefined;
const boardOut = (b: Board) => ({ ...b, scene: JSON.parse(b.scene) });
const SNAPSHOT_EVERY_MS = 4000;
function saveScene(b: Board, scene: unknown) {
  const s = JSON.stringify(scene);
  db.prepare('UPDATE boards SET scene = ?, updated_at = ? WHERE id = ?').run(s, now(), b.id);
  const last = db.prepare('SELECT created_at FROM board_snapshots WHERE board_id = ? ORDER BY created_at DESC LIMIT 1').get(b.id) as { created_at: number } | undefined;
  if (!last || now() - last.created_at > SNAPSHOT_EVERY_MS) db.prepare('INSERT INTO board_snapshots (board_id, scene, created_at) VALUES (?, ?, ?)').run(b.id, s, now());
}
app.get('/api/boards', auth, (req, res) => {
  const rows = req.query.problem
    ? db.prepare('SELECT id, problem_slug, title, mode, updated_at, is_public, share_token, collab FROM boards WHERE user_id = ? AND problem_slug = ? ORDER BY updated_at DESC').all(req.user!.id, String(req.query.problem))
    : db.prepare('SELECT id, problem_slug, title, mode, updated_at, is_public, share_token, collab FROM boards WHERE user_id = ? ORDER BY updated_at DESC').all(req.user!.id);
  res.json(rows);
});
app.post('/api/boards', auth, (req, res) => {
  const { problemSlug, title, mode, scene } = req.body ?? {};
  const r = db.prepare('INSERT INTO boards (user_id, problem_slug, title, mode, scene, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(req.user!.id, typeof problemSlug === 'string' ? problemSlug : null, String(title || 'Untitled board').slice(0, 120), String(mode || 'freehand').slice(0, 30), JSON.stringify(scene ?? { elements: [] }), now(), now());
  res.json(boardOut(ownBoard(r.lastInsertRowid, req.user!.id)!));
});
app.get('/api/boards/:id', auth, (req, res) => { const b = ownBoard(req.params.id, req.user!.id); b ? res.json(boardOut(b)) : res.status(404).json({ error: 'Board not found' }); });
app.put('/api/boards/:id', auth, (req, res) => {
  const b = ownBoard(req.params.id, req.user!.id);
  if (!b) return res.status(404).json({ error: 'Board not found' });
  const { title, mode, scene } = req.body ?? {};
  if (title !== undefined || mode !== undefined) db.prepare('UPDATE boards SET title = COALESCE(?, title), mode = COALESCE(?, mode), updated_at = ? WHERE id = ?').run(title ? String(title).slice(0, 120) : null, mode ? String(mode).slice(0, 30) : null, now(), b.id);
  if (scene !== undefined) { if (!Array.isArray(scene?.elements)) return res.status(400).json({ error: 'scene.elements must be an array' }); saveScene(b, scene); broadcast(b.id, null, { type: 'scene', elements: scene.elements }); }
  res.json({ ok: true, updated_at: now() });
});
app.delete('/api/boards/:id', auth, (req, res) => { db.prepare('DELETE FROM boards WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id); res.json({ ok: true }); });
app.get('/api/boards/:id/snapshots', auth, (req, res) => {
  const b = ownBoard(req.params.id, req.user!.id);
  if (!b) return res.status(404).json({ error: 'Board not found' });
  const all = db.prepare('SELECT created_at, scene FROM board_snapshots WHERE board_id = ? ORDER BY created_at').all(b.id) as { created_at: number; scene: string }[];
  const step = Math.ceil(all.length / 400); // cap payload; keep first & last
  res.json(all.filter((_, i) => i % step === 0 || i === all.length - 1).map((s) => ({ at: s.created_at, elements: JSON.parse(s.scene).elements })));
});
app.post('/api/boards/:id/share', auth, (req, res) => {
  const b = ownBoard(req.params.id, req.user!.id);
  if (!b) return res.status(404).json({ error: 'Board not found' });
  const token = b.share_token ?? randomBytes(12).toString('base64url');
  db.prepare('UPDATE boards SET share_token = ?, is_public = ?, collab = ? WHERE id = ?').run(token, req.body?.isPublic ? 1 : 0, req.body?.collab ? 1 : 0, b.id);
  res.json({ token, isPublic: !!req.body?.isPublic, collab: !!req.body?.collab });
});
app.post('/api/boards/:id/unshare', auth, (req, res) => { db.prepare('UPDATE boards SET share_token = NULL, is_public = 0, collab = 0 WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id); res.json({ ok: true }); });

const sharedBoard = (token: string) => db.prepare('SELECT b.*, u.name AS owner FROM boards b JOIN users u ON u.id = b.user_id WHERE b.share_token = ?').get(token) as (Board & { owner: string }) | undefined;
const commentsOf = (boardId: number) => db.prepare('SELECT c.id, c.body, c.created_at, u.name FROM comments c JOIN users u ON u.id = c.user_id WHERE c.board_id = ? ORDER BY c.id').all(boardId);
app.get('/api/shared/:token', (req, res) => {
  const b = sharedBoard(String(req.params.token));
  if (!b) return res.status(404).json({ error: 'This link is no longer shared' });
  res.json({ id: b.id, title: b.title, problem_slug: b.problem_slug, owner: b.owner, collab: !!b.collab, isOwner: req.user?.id === b.user_id, scene: JSON.parse(b.scene), comments: commentsOf(b.id) });
});
app.post('/api/shared/:token/comments', auth, (req, res) => {
  const b = sharedBoard(String(req.params.token));
  const body = String(req.body?.body ?? '').trim().slice(0, 2000);
  if (!b) return res.status(404).json({ error: 'Not found' });
  if (!body) return res.status(400).json({ error: 'Comment is empty' });
  db.prepare('INSERT INTO comments (board_id, user_id, body, created_at) VALUES (?, ?, ?, ?)').run(b.id, req.user!.id, body, now());
  res.json(commentsOf(b.id));
});
app.get('/api/public', (_req, res) => {
  res.json(db.prepare(`SELECT b.title, b.problem_slug, b.share_token, b.updated_at, u.name AS owner, (SELECT COUNT(*) FROM comments c WHERE c.board_id = b.id) AS comments
    FROM boards b JOIN users u ON u.id = b.user_id WHERE b.is_public = 1 AND b.share_token IS NOT NULL ORDER BY b.updated_at DESC LIMIT 100`).all());
});

// ---------- notes & code ----------
app.get('/api/notes/:slug', auth, (req, res) => res.json(db.prepare('SELECT content, updated_at FROM notes WHERE user_id = ? AND problem_slug = ?').get(req.user!.id, req.params.slug) ?? { content: '' }));
app.put('/api/notes/:slug', auth, (req, res) => {
  db.prepare('INSERT INTO notes VALUES (?, ?, ?, ?) ON CONFLICT (user_id, problem_slug) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at')
    .run(req.user!.id, req.params.slug, String(req.body?.content ?? '').slice(0, 100_000), now());
  res.json({ ok: true });
});
app.get('/api/code/:slug', auth, (req, res) => res.json(Object.fromEntries((db.prepare('SELECT language, code FROM code_solutions WHERE user_id = ? AND problem_slug = ?').all(req.user!.id, req.params.slug) as any[]).map((r) => [r.language, r.code]))));
app.put('/api/code/:slug/:lang', auth, (req, res) => {
  if (!['python', 'java', 'cpp'].includes(String(req.params.lang))) return res.status(400).json({ error: 'Unknown language' });
  db.prepare('INSERT INTO code_solutions VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, problem_slug, language) DO UPDATE SET code = excluded.code, updated_at = excluded.updated_at')
    .run(req.user!.id, req.params.slug, req.params.lang, String(req.body?.code ?? '').slice(0, 100_000), now());
  res.json({ ok: true });
});
const running = new Set<number>();
app.post('/api/run', auth, async (req, res) => {
  if (running.has(req.user!.id)) return res.status(429).json({ error: 'A run is already in progress' });
  running.add(req.user!.id);
  try { res.json(await runCode(String(req.body?.language), String(req.body?.code ?? ''))); } finally { running.delete(req.user!.id); }
});

// ---------- attempts: practice, interview, evaluation ----------
type Attempt = { id: number; user_id: number; problem_slug: string; kind: string; mode: string; board_id: number | null; time_limit_sec: number | null; started_at: number; submitted_at: number | null; duration_sec: number | null; score: number | null; evaluation: string | null; transcript: string; hints_used: number };
const ownAttempt = (id: unknown, userId: number) => db.prepare('SELECT * FROM attempts WHERE id = ? AND user_id = ?').get(Number(id), userId) as Attempt | undefined;
const attemptOut = (a: Attempt) => ({ ...a, evaluation: a.evaluation && JSON.parse(a.evaluation), transcript: JSON.parse(a.transcript) });
const MODES = ['guided', 'independent', 'interview', 'challenge'];
app.post('/api/attempts', auth, (req, res) => {
  const { problemSlug, mode, timeLimitSec, boardId } = req.body ?? {};
  const p = getProblem(String(problemSlug), req.user!.id);
  if (!p) return res.status(404).json({ error: 'Unknown problem' });
  if (!MODES.includes(mode)) return res.status(400).json({ error: 'Invalid mode' });
  if (boardId && !ownBoard(boardId, req.user!.id)) return res.status(404).json({ error: 'Board not found' });
  const r = db.prepare('INSERT INTO attempts (user_id, problem_slug, kind, mode, board_id, time_limit_sec, started_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(req.user!.id, p.slug, p.kind, mode, boardId ?? null, Number(timeLimitSec) > 0 ? Math.min(Number(timeLimitSec), 4 * 3600) : null, now());
  res.json(attemptOut(ownAttempt(r.lastInsertRowid, req.user!.id)!));
});
app.get('/api/attempts', auth, (req, res) => {
  const rows = db.prepare('SELECT id, problem_slug, kind, mode, started_at, submitted_at, duration_sec, score, time_limit_sec, hints_used FROM attempts WHERE user_id = ? ORDER BY started_at DESC LIMIT 200').all(req.user!.id);
  res.json(rows);
});
app.get('/api/attempts/:id', auth, (req, res) => { const a = ownAttempt(req.params.id, req.user!.id); a ? res.json(attemptOut(a)) : res.status(404).json({ error: 'Not found' }); });
app.put('/api/attempts/:id', auth, (req, res) => {
  const a = ownAttempt(req.params.id, req.user!.id);
  if (!a || a.submitted_at) return res.status(409).json({ error: 'Attempt is closed' });
  if (req.body?.boardId && ownBoard(req.body.boardId, req.user!.id)) db.prepare('UPDATE attempts SET board_id = ? WHERE id = ?').run(req.body.boardId, a.id);
  if (req.body?.hintUsed) db.prepare('UPDATE attempts SET hints_used = hints_used + 1 WHERE id = ?').run(a.id);
  res.json(attemptOut(ownAttempt(a.id, req.user!.id)!));
});
const boardGraph = (a: Attempt, userId: number) => { const b = a.board_id ? ownBoard(a.board_id, userId) : undefined; return extractGraph(b ? JSON.parse(b.scene).elements : []); };
app.post('/api/attempts/:id/interviewer', auth, async (req, res) => {
  const a = ownAttempt(req.params.id, req.user!.id);
  if (!a) return res.status(404).json({ error: 'Not found' });
  const p = getProblem(a.problem_slug, req.user!.id)!;
  const transcript = JSON.parse(a.transcript) as { role: 'user' | 'assistant'; content: string }[];
  const msg = String(req.body?.message ?? '').trim().slice(0, 4000);
  if (msg) transcript.push({ role: 'user', content: msg });
  const notes = String(req.body?.notes ?? '');
  const { reply, source } = await interviewerReply(p, boardGraph(a, req.user!.id), notes, transcript);
  transcript.push({ role: 'assistant', content: reply });
  db.prepare('UPDATE attempts SET transcript = ? WHERE id = ?').run(JSON.stringify(transcript), a.id);
  res.json({ transcript, source });
});
app.post('/api/attempts/:id/submit', auth, async (req, res) => {
  const a = ownAttempt(req.params.id, req.user!.id);
  if (!a) return res.status(404).json({ error: 'Not found' });
  if (a.submitted_at) return res.json(attemptOut(a));
  const p = getProblem(a.problem_slug, req.user!.id)!;
  const notes = String(req.body?.notes ?? '').slice(0, 100_000);
  // The editor may never have been opened this session; fall back to the user's saved code for this problem.
  const saved = (db.prepare('SELECT language, code FROM code_solutions WHERE user_id = ? AND problem_slug = ?').all(req.user!.id, a.problem_slug) as { language: string; code: string }[]).map((r) => `// ${r.language}\n${r.code}`).join('\n\n');
  const code = (String(req.body?.code ?? '') || saved).slice(0, 100_000);
  const duration = Math.round((now() - a.started_at) / 1000);
  const ev = await evaluate({ problem: p, graph: boardGraph(a, req.user!.id), notes, code, transcript: JSON.parse(a.transcript), mode: a.mode, durationSec: duration });
  // Guided mode leans on hints; dock a little per hint so independent work counts for more.
  if (a.mode === 'guided') ev.overall = Math.max(0, ev.overall - a.hints_used * 2);
  db.prepare('UPDATE attempts SET submitted_at = ?, duration_sec = ?, score = ?, evaluation = ? WHERE id = ?').run(now(), duration, Math.round(ev.overall), JSON.stringify(ev), a.id);
  res.json(attemptOut(ownAttempt(a.id, req.user!.id)!));
});

// ---------- challenges & what-if ----------
app.post('/api/challenges/:slug/submit', auth, async (req, res) => {
  const c = flawedArchitectures.find((x) => x.slug === req.params.slug);
  if (!c) return res.status(404).json({ error: 'Unknown challenge' });
  const answer = String(req.body?.answer ?? '').slice(0, 20_000);
  const b = req.body?.boardId ? ownBoard(req.body.boardId, req.user!.id) : undefined;
  const g = extractGraph(b ? JSON.parse(b.scene).elements : []);
  const full = `${answer}\n${g.nodes.map((n) => n.label).join('\n')}\n${g.edges.map((e) => e.label).join(' ')}`;
  const results = await Promise.all(c.issues.map(async (i) => ({ ...i, ...(await gradeFreeform(`In this architecture: ${c.description}\nDid the candidate identify and fix this issue: ${i.type} - ${i.description}?`, full, i.keywords)) })));
  const score = Math.round(results.reduce((s, r) => s + r.score, 0) / results.length * 10);
  const r = db.prepare('INSERT INTO attempts (user_id, problem_slug, kind, mode, board_id, started_at, submitted_at, duration_sec, score, evaluation) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(req.user!.id, `challenge:${c.slug}`, 'HLD', 'challenge', b?.id ?? null, Number(req.body?.startedAt) || now(), now(), Math.round((now() - (Number(req.body?.startedAt) || now())) / 1000), score, JSON.stringify({ issues: results }));
  res.json({ id: r.lastInsertRowid, score, issues: results });
});
app.post('/api/whatif', auth, async (req, res) => {
  const s = whatIfScenarios.find((x) => x.id === req.body?.scenarioId);
  const custom = typeof req.body?.prompt === 'string' ? req.body.prompt.slice(0, 1000) : '';
  if (!s && !custom) return res.status(404).json({ error: 'Unknown scenario' });
  res.json(await gradeFreeform(s?.prompt ?? custom, String(req.body?.answer ?? '').slice(0, 20_000), s?.keywords ?? problemBySlug.get(String(req.body?.slug))?.rubric.flatMap((r) => r.keywords) ?? ['replica', 'failover', 'cache', 'queue', 'autoscale', 'degrade']));
});

// ---------- daily, quizzes, stats ----------
const DAILY_ITEMS = ['lld', 'hld', 'concept', 'pattern'];
const today = () => new Date().toISOString().slice(0, 10);
app.get('/api/daily', auth, (req, res) => res.json({ day: today(), done: (db.prepare('SELECT item FROM daily_completions WHERE user_id = ? AND day = ?').all(req.user!.id, today()) as any[]).map((r) => r.item) }));
app.post('/api/daily/complete', auth, (req, res) => {
  if (!DAILY_ITEMS.includes(req.body?.item)) return res.status(400).json({ error: 'Unknown item' });
  db.prepare('INSERT OR IGNORE INTO daily_completions VALUES (?, ?, ?)').run(req.user!.id, today(), req.body.item);
  res.json({ ok: true });
});
// Incident lab: the client sends what the player did; the score is recomputed here from the shared engine.
app.get('/api/incidents/results', auth, (req, res) => res.json(db.prepare('SELECT slug, MAX(score) AS best, COUNT(*) AS runs FROM incident_runs WHERE user_id = ? GROUP BY slug').all(req.user!.id)));
app.post('/api/incidents/:slug/runs', auth, (req, res) => {
  const inc = incidentBySlug.get(String(req.params.slug));
  if (!inc) return res.status(404).json({ error: 'Unknown incident' });
  const b = req.body ?? {};
  const events = Array.isArray(b.events) ? b.events.slice(0, 200).filter((e: any) => (e?.type === 'open' || e?.type === 'action') && typeof e.id === 'string') : null;
  if (!events || typeof b.severity !== 'string' || !Number.isInteger(b.rootCause) || !Array.isArray(b.evidence) || typeof b.postmortem !== 'string')
    return res.status(400).json({ error: 'Invalid run' });
  const report = scoreRun(inc, { events, severity: b.severity, rootCause: b.rootCause, evidence: b.evidence.filter((x: unknown) => typeof x === 'string').slice(0, 20), postmortem: b.postmortem.slice(0, 20_000) });
  db.prepare('INSERT INTO incident_runs (user_id, slug, score, minutes, report, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(req.user!.id, inc.slug, report.score, report.minutes, JSON.stringify(report), now());
  db.prepare('INSERT OR IGNORE INTO daily_completions VALUES (?, ?, ?)').run(req.user!.id, today(), 'learn');
  res.json(report);
});
app.get('/api/quiz', auth, (req, res) => res.json(db.prepare('SELECT path_slug, lesson, score, total FROM quiz_results WHERE user_id = ?').all(req.user!.id)));
app.post('/api/quiz', auth, (req, res) => {
  const { pathSlug, lesson, score, total } = req.body ?? {};
  if (typeof pathSlug !== 'string' || ![lesson, score, total].every(Number.isInteger)) return res.status(400).json({ error: 'Invalid result' });
  db.prepare('INSERT INTO quiz_results VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, path_slug, lesson) DO UPDATE SET score = MAX(score, excluded.score), total = excluded.total').run(req.user!.id, pathSlug, lesson, score, total);
  db.prepare('INSERT OR IGNORE INTO daily_completions VALUES (?, ?, ?)').run(req.user!.id, today(), 'learn');
  res.json({ ok: true });
});

const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
app.get('/api/stats', auth, (req, res) => {
  const uid = req.user!.id;
  const attempts = db.prepare('SELECT * FROM attempts WHERE user_id = ? ORDER BY started_at DESC').all(uid) as Attempt[];
  const done = attempts.filter((a) => a.submitted_at);
  const activeDays = new Set([...done.map((a) => dayKey(a.submitted_at!)), ...(db.prepare('SELECT day FROM daily_completions WHERE user_id = ?').all(uid) as any[]).map((r) => r.day)]);
  let streak = 0;
  for (let d = new Date(); ; d.setUTCDate(d.getUTCDate() - 1)) {
    const k = d.toISOString().slice(0, 10);
    if (activeDays.has(k)) streak++; else if (k !== today()) break; // today not yet active doesn't break the streak
  }
  let best = 0, run = 0, prev = '';
  for (const k of [...activeDays].sort()) { run = prev && (Date.parse(k) - Date.parse(prev)) === 864e5 ? run + 1 : 1; best = Math.max(best, run); prev = k; }

  const solved = (kind: string) => new Set(done.filter((a) => a.kind === kind && !a.problem_slug.startsWith('challenge:') && (a.score ?? 0) >= 50).map((a) => a.problem_slug)).size;
  const calendar: Record<string, number> = {};
  for (const a of done) calendar[dayKey(a.submitted_at!)] = (calendar[dayKey(a.submitted_at!)] ?? 0) + 1;

  // Weakness tracker: average dimension scores and topic-tag scores across evaluated attempts.
  const dimAgg = new Map<string, { sum: number; n: number }>(), tagAgg = new Map<string, { sum: number; n: number }>();
  for (const a of done) {
    const ev = a.evaluation ? JSON.parse(a.evaluation) : null;
    for (const d of ev?.dimensions ?? []) { const x = dimAgg.get(d.name) ?? { sum: 0, n: 0 }; x.sum += d.score; x.n++; dimAgg.set(d.name, x); }
    for (const t of problemBySlug.get(a.problem_slug)?.tags ?? []) { const x = tagAgg.get(t) ?? { sum: 0, n: 0 }; x.sum += (a.score ?? 0) / 10; x.n++; tagAgg.set(t, x); }
  }
  const avg = (m: Map<string, { sum: number; n: number }>) => [...m].map(([name, v]) => ({ name, score: +(v.sum / v.n).toFixed(1), samples: v.n })).sort((a, b) => a.score - b.score);
  const weakTags = avg(tagAgg).filter((t) => t.score < 6);
  const attempted = new Set(done.map((a) => a.problem_slug));
  const recommended = problems.filter((p) => !attempted.has(p.slug) && p.tags.some((t) => weakTags.slice(0, 3).some((w) => w.name === t))).slice(0, 4).map((p) => p.slug);

  const hours = done.reduce((s, a) => s + (a.duration_sec ?? 0), 0) / 3600;
  const scored = done.filter((a) => a.score != null);
  const avgScore = scored.length ? Math.round(scored.reduce((s, a) => s + a.score!, 0) / scored.length) : null;
  const weekAgo = now() - 7 * 864e5;
  const settings = JSON.parse(req.user!.settings);
  const achievements = [
    { id: 'first', title: 'First design', desc: 'Submit your first solution', earned: done.length >= 1 },
    { id: 'five', title: 'Warmed up', desc: 'Submit 5 solutions', earned: done.length >= 5 },
    { id: 'interview', title: 'Under pressure', desc: 'Finish a timed interview', earned: done.some((a) => a.mode === 'interview') },
    { id: 'solo', title: 'No training wheels', desc: 'Score 70+ in independent mode', earned: done.some((a) => a.mode === 'independent' && (a.score ?? 0) >= 70) },
    { id: 'both', title: 'Full stack architect', desc: 'Solve an LLD and an HLD problem', earned: solved('LLD') > 0 && solved('HLD') > 0 },
    { id: 'streak7', title: 'One week streak', desc: 'Practise 7 days in a row', earned: best >= 7 },
    { id: 'fixer', title: 'Fixer', desc: 'Complete an improvement challenge', earned: done.some((a) => a.mode === 'challenge') },
    { id: 'ace', title: 'Ace', desc: 'Score 90+ on any problem', earned: done.some((a) => (a.score ?? 0) >= 90) },
  ];
  res.json({
    streak, bestStreak: best, totalSolved: solved('LLD') + solved('HLD'),
    lld: { solved: solved('LLD'), total: problems.filter((p) => p.kind === 'LLD').length },
    hld: { solved: solved('HLD'), total: problems.filter((p) => p.kind === 'HLD').length },
    hours: +hours.toFixed(1), avgScore, calendar,
    scoreTrend: scored.slice(0, 30).reverse().map((a) => ({ at: a.submitted_at, score: a.score, slug: a.problem_slug })),
    weakDimensions: avg(dimAgg), weakTags, recommended,
    recent: attempts.slice(0, 8).map((a) => ({ id: a.id, slug: a.problem_slug, mode: a.mode, score: a.score, startedAt: a.started_at, submitted: !!a.submitted_at, duration: a.duration_sec })),
    achievements, goal: { weeklyTarget: settings.weeklyTarget ?? 5, thisWeek: done.filter((a) => a.submitted_at! > weekAgo).length },
  });
});
app.get('/api/ai/status', async (_req, res) => res.json({ ...aiStatus(), sandbox: await dockerAvailable() }));

// ---------- static (production) ----------
if (existsSync('dist')) {
  app.use(express.static('dist'));
  app.get(/^(?!\/api|\/ws).*/, (_req, res) => res.sendFile('index.html', { root: 'dist' }));
}
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => { console.error(err); res.status(500).json({ error: 'Something went wrong' }); });

// ---------- realtime collaboration ----------
const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const rooms = new Map<number, Set<WebSocket>>();
function broadcast(boardId: number, from: WebSocket | null, msg: object) {
  const data = JSON.stringify(msg);
  for (const c of rooms.get(boardId) ?? []) if (c !== from && c.readyState === WebSocket.OPEN) c.send(data);
}
wss.on('connection', (ws, req) => {
  const url = new URL(req.url ?? '', 'http://x');
  const user = userFromToken(req.headers.cookie?.split(';').map((c) => c.trim().split('=')).find(([k]) => k === 'sid')?.[1]);
  const token = url.searchParams.get('share');
  const row = token ? sharedBoard(token) : db.prepare('SELECT * FROM boards WHERE id = ?').get(Number(url.searchParams.get('board'))) as Board | undefined;
  const canEdit = !!row && !!user && (row.user_id === user.id || (!!token && !!row.collab));
  const canView = !!row && (canEdit || !!token);
  if (!row || !canView) return ws.close(4003, 'forbidden');
  const room = rooms.get(row.id) ?? new Set(); room.add(ws); rooms.set(row.id, room);
  const peers = () => broadcast(row.id, null, { type: 'peers', count: rooms.get(row.id)?.size ?? 0 });
  peers();
  ws.on('message', (raw) => {
    if (!canEdit) return;
    let msg: any; try { msg = JSON.parse(String(raw)); } catch { return; }
    if (msg.type === 'scene' && Array.isArray(msg.elements)) {
      // Merge by element version so concurrent editors don't clobber each other.
      const cur = db.prepare('SELECT * FROM boards WHERE id = ?').get(row.id) as Board;
      const scene = JSON.parse(cur.scene), byId = new Map<string, any>((scene.elements ?? []).map((e: any) => [e.id, e]));
      for (const e of msg.elements) if (e?.id && (!byId.has(e.id) || (e.version ?? 0) >= (byId.get(e.id).version ?? 0))) byId.set(e.id, e);
      saveScene(cur, { ...scene, elements: [...byId.values()] });
      broadcast(row.id, ws, { type: 'scene', elements: msg.elements, from: user!.name });
    } else if (msg.type === 'pointer') broadcast(row.id, ws, { type: 'pointer', x: msg.x, y: msg.y, name: user!.name });
  });
  ws.on('close', () => { room.delete(ws); peers(); });
});

// Hosts set PORT in production; in dev PORT belongs to Vite, so the API keeps 3001.
const PORT = Number(process.env.API_PORT ?? (process.env.NODE_ENV === 'production' ? process.env.PORT : undefined) ?? 3001);
server.listen(PORT, () => {
  console.log(`API on http://localhost:${PORT}  (checking Claude credentials…)`);
  dockerAvailable().then((ok) => { if (ok) for (const img of ['eclipse-temurin:21-jdk', 'gcc:14']) execFile('docker', ['pull', '-q', img], () => {}); });
});
