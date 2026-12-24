import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const DB_PATH = process.env.DB_PATH ?? 'data/app.db';
mkdirSync(dirname(DB_PATH), { recursive: true });
export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Ordered, append-only migrations; user_version tracks what has run.
const migrations = [
  `CREATE TABLE users (
     id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password_hash TEXT NOT NULL,
     settings TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL);
   CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
   CREATE TABLE boards (
     id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, problem_slug TEXT,
     title TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'freehand', scene TEXT NOT NULL DEFAULT '{"elements":[]}',
     share_token TEXT UNIQUE, is_public INTEGER NOT NULL DEFAULT 0, collab INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
   CREATE INDEX boards_user ON boards(user_id, problem_slug);
   CREATE TABLE board_snapshots (id INTEGER PRIMARY KEY, board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE, scene TEXT NOT NULL, created_at INTEGER NOT NULL);
   CREATE INDEX snaps_board ON board_snapshots(board_id, created_at);
   CREATE TABLE code_solutions (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, problem_slug TEXT NOT NULL, language TEXT NOT NULL,
     code TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (user_id, problem_slug, language));
   CREATE TABLE notes (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, problem_slug TEXT NOT NULL, content TEXT NOT NULL,
     updated_at INTEGER NOT NULL, PRIMARY KEY (user_id, problem_slug));
   CREATE TABLE attempts (
     id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, problem_slug TEXT NOT NULL, kind TEXT NOT NULL,
     mode TEXT NOT NULL, board_id INTEGER REFERENCES boards(id) ON DELETE SET NULL, time_limit_sec INTEGER,
     started_at INTEGER NOT NULL, submitted_at INTEGER, duration_sec INTEGER, score INTEGER,
     evaluation TEXT, transcript TEXT NOT NULL DEFAULT '[]', hints_used INTEGER NOT NULL DEFAULT 0);
   CREATE INDEX attempts_user ON attempts(user_id, started_at);
   CREATE TABLE custom_problems (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, data TEXT NOT NULL, created_at INTEGER NOT NULL);
   CREATE TABLE comments (id INTEGER PRIMARY KEY, board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL, created_at INTEGER NOT NULL);
   CREATE TABLE daily_completions (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, day TEXT NOT NULL, item TEXT NOT NULL, PRIMARY KEY (user_id, day, item));
   CREATE TABLE quiz_results (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, path_slug TEXT NOT NULL, lesson INTEGER NOT NULL, score INTEGER NOT NULL, total INTEGER NOT NULL,
     PRIMARY KEY (user_id, path_slug, lesson));`,
  `CREATE TABLE incident_runs (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, slug TEXT NOT NULL,
     score INTEGER NOT NULL, minutes INTEGER NOT NULL, report TEXT NOT NULL, created_at INTEGER NOT NULL);
   CREATE INDEX incident_runs_user ON incident_runs(user_id, slug);`,
];

const version = db.pragma('user_version', { simple: true }) as number;
for (let i = version; i < migrations.length; i++) {
  db.transaction(() => { db.exec(migrations[i]); db.pragma(`user_version = ${i + 1}`); })();
}

export const now = () => Date.now();
