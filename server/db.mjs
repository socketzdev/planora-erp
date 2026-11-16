import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export function openDatabase(filePath) {
  if (filePath !== ':memory:') mkdirSync(dirname(filePath), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(filePath)
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA trusted_schema = OFF;')
  if (filePath !== ':memory:') db.exec('PRAGMA journal_mode = WAL;')
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
      created_at INTEGER NOT NULL,
      password_changed_at INTEGER NOT NULL,
      mfa_secret_cipher TEXT,
      mfa_pending_cipher TEXT,
      mfa_pending_until INTEGER,
      mfa_last_step INTEGER NOT NULL DEFAULT -1
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL,
      idle_until INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_by_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS sessions_expiration ON sessions(expires_at);
    CREATE TABLE IF NOT EXISTS login_limits (
      bucket_hash TEXT PRIMARY KEY,
      failures INTEGER NOT NULL,
      window_start INTEGER NOT NULL,
      blocked_until INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS login_limits_expire ON login_limits(window_start);
    CREATE TABLE IF NOT EXISTS recovery_codes (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      PRIMARY KEY (user_id, code_hash)
    );
    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      phone TEXT,
      platform TEXT NOT NULL DEFAULT 'food' CHECK (platform IN ('food')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
      created_at INTEGER NOT NULL,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT
    );
    CREATE INDEX IF NOT EXISTS companies_by_created ON companies(created_at);
    CREATE INDEX IF NOT EXISTS companies_by_status_created ON companies(status, created_at DESC, id DESC);
    CREATE TABLE IF NOT EXISTS admin_audit (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      event TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS admin_audit_by_entity ON admin_audit(entity_type, entity_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      description TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS auth_audit (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      event TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS audit_by_user_time ON auth_audit(user_id, created_at);
  `)
  const columns = db.prepare('PRAGMA table_info(users)').all()
  inTransaction(db, () => {
    if (!columns.some(column => column.name === 'role')) {
      db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'superadmin'))")
    }
    const recorded = new Set(db.prepare('SELECT version FROM schema_migrations').all().map(row => row.version))
    const stamp = Date.now()
    if (!recorded.has(1)) {
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES (1, ?, ?)')
        .run('Baseline: authentication, sessions, MFA and companies', stamp)
    }
    if (!recorded.has(2)) {
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES (2, ?, ?)')
        .run('Company status tracking, audit events and listing indexes', stamp)
    }
  })
  return db
}

export function inTransaction(db, work) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
