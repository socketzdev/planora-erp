import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../server/db.mjs'

// Lightweight v13 database fixture with genuine prior CHECK/foreign-key layout,
// built without importing the current migration code for its initial schema.
test('v13 commercial contracts and ledger survive the upgrade through v26', t => {
  const folder=mkdtempSync(join(tmpdir(),'planora-billing-v13-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  const path=join(folder,'legacy.sqlite')
  const raw=new DatabaseSync(path)
  raw.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      password_changed_at INTEGER NOT NULL,
      mfa_secret_cipher TEXT,
      mfa_pending_cipher TEXT,
      mfa_pending_until INTEGER,
      mfa_last_step INTEGER NOT NULL DEFAULT -1
    );
    CREATE TABLE companies (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
      phone TEXT, platform TEXT NOT NULL DEFAULT 'food',
      status TEXT NOT NULL DEFAULT 'active',
      created_at INTEGER NOT NULL, created_by TEXT NOT NULL
    );
    CREATE TABLE billing_subscriptions (
      company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
      plan_code TEXT NOT NULL CHECK(plan_code IN ('core','pro','prime')),
      status TEXT NOT NULL CHECK(status IN ('trialing','active','past_due','suspended','canceled')),
      source TEXT NOT NULL CHECK(source IN ('trial','courtesy','gateway')),
      period_end INTEGER NOT NULL, grace_until INTEGER,
      created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,updated_by TEXT
    );
    CREATE TABLE billing_invoices (
      id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,provider_id TEXT NOT NULL UNIQUE,
      amount_cents INTEGER NOT NULL CHECK(amount_cents>0),currency TEXT NOT NULL DEFAULT 'BRL',
      status TEXT NOT NULL CHECK(status IN ('pending','paid','failed','refunded')),
      issued_at INTEGER NOT NULL, paid_at INTEGER
    );
    CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY,description TEXT NOT NULL,applied_at INTEGER NOT NULL);
  `)
  const now=Date.UTC(2026,10,20),owner=randomUUID(),company=randomUUID(),invoice=randomUUID()
  raw.prepare('INSERT INTO users(id,email,password_hash,created_at,password_changed_at) VALUES(?,?,?,?,?)')
    .run(owner,'upgrade@example.test','hash',now,now)
  raw.prepare('INSERT INTO companies(id,name,slug,created_at,created_by) VALUES(?,?,?,?,?)')
    .run(company,'Legacy Restaurant','legacy-restaurant',now,owner)
  raw.prepare('INSERT INTO billing_subscriptions(company_id,plan_code,status,source,period_end,created_at,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?)')
    .run(company,'pro','active','courtesy',now+30*86400000,now,now,owner)
  raw.prepare('INSERT INTO billing_invoices(id,company_id,provider,provider_id,amount_cents,status,issued_at,paid_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(invoice,company,'migration_fixture','fixture-receipt',14990,'paid',now,now)
  raw.prepare('INSERT INTO schema_migrations(version,description,applied_at) VALUES(13,?,?)')
    .run('Existing version 13 billing',now)
  raw.close()

  const db=openDatabase(path)
  try {
    const record=db.prepare('SELECT plan_code,plan_version_id,period_end FROM billing_subscriptions WHERE company_id=?').get(company)
    assert.equal(record.plan_code,'pro')
    assert.ok(record.plan_version_id>0)
    assert.equal(record.period_end,now+30*86400000)
    const version=db.prepare('SELECT monthly_cents,annual_cents,max_users FROM billing_plan_versions WHERE id=?').get(record.plan_version_id)
    assert.equal(version.monthly_cents,14990)
    assert.equal(version.annual_cents,149900)
    assert.equal(version.max_users,15)
    assert.equal(db.prepare('SELECT status FROM billing_invoices WHERE id=?').get(invoice).status,'paid')
    assert.equal(db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get().v,26)
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
  } finally {db.close()}
  const reopened=openDatabase(path)
  try {
    assert.equal(reopened.prepare('SELECT COUNT(*) AS n FROM billing_plan_versions').get().n,3)
    assert.equal(reopened.prepare('SELECT COUNT(*) AS n FROM billing_subscriptions').get().n,1)
    assert.equal(reopened.prepare('SELECT COUNT(*) AS n FROM billing_invoices').get().n,1)
  } finally {reopened.close()}
})

