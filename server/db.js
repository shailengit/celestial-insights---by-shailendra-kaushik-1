import Database from 'better-sqlite3';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'celestial.db');

const db = new Database(DB_PATH);

// Multi-user ready: a `users` table exists now (unused for single-user mode)
// so adding auth later is a small change. Profiles reference user_id (nullable).
db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    dob TEXT NOT NULL,
    time TEXT NOT NULL,
    location TEXT NOT NULL DEFAULT '',
    lat REAL,
    lon REAL,
    location_type TEXT NOT NULL DEFAULT 'location',
    timezone TEXT,
    life_context TEXT,
    interview TEXT,
    data TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_profiles_name ON profiles(name);
  CREATE INDEX IF NOT EXISTS idx_profiles_user ON profiles(user_id);

  -- Marketing leads (email capture)
  CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    name TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Subscription status (single-owner for now; multi-user later)
  CREATE TABLE IF NOT EXISTS subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan TEXT NOT NULL DEFAULT 'free',
    status TEXT NOT NULL DEFAULT 'inactive',
    stripe_customer_id TEXT,
    stripe_subscription_id TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// Migration: ensure newer columns exist (for DBs created before them).
const profileCols = db.prepare("PRAGMA table_info(profiles)").all();
if (!profileCols.some((c) => c.name === 'interview')) {
  db.exec("ALTER TABLE profiles ADD COLUMN interview TEXT");
}
if (!profileCols.some((c) => c.name === 'timezone')) {
  db.exec("ALTER TABLE profiles ADD COLUMN timezone TEXT");
}

export default db;
