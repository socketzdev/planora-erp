import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { request as httpRequest } from 'node:http'
import { openDatabase } from '../server/db.mjs'
import { createCompany, updateCompanyStatus } from '../server/admin.mjs'
import { provisionWorkspace } from '../server/provisioning.mjs'
import { createInvitation, teamActor } from '../server/team.mjs'
import { createSession } from '../server/store.mjs'
import { createApiServer } from '../server/app.mjs'

function fixture(t){
  const db=openDatabase(':memory:')
  t.after(()=>db.close())
  const id=randomUUID(),now=Date.now()
  db.prepare("INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,'superadmin','owner',?,?)")
    .run(id,'race-admin@example.test','irrelevant-hash',now,now)
  const actor={id}
  const company=createCompany(db,actor,{name:'Empresa Inicial QA'}).company
  assert.ok(company)
  const downgrade=()=>db.prepare("UPDATE users SET platform_role='viewer' WHERE id=?").run(id)
  const revoke=()=>db.prepare("UPDATE users SET role='user',platform_role='viewer' WHERE id=?").run(id)
  return {db,id,actor,company,downgrade,revoke}
}

test('SEC-TOCTOU: company creation rejects a role revoked after HTTP authorization snapshot',t=>{
  const f=fixture(t)
  f.revoke()
  const result=createCompany(f.db,f.actor,{name:'Empresa Nao Autorizada'})
  assert.equal(result.error,'ADMIN_READ_ONLY')
  assert.equal(f.db.prepare("SELECT COUNT(*) n FROM companies WHERE name='Empresa Nao Autorizada'").get().n,0)
})
test('SEC-TOCTOU: company update rejects stale viewer authorization',t=>{
  const f=fixture(t)
  f.downgrade()
  const result=updateCompanyStatus(f.db,f.actor,f.company.id,{name:'Risco de Mutacao'})
  assert.equal(result.error,'ADMIN_READ_ONLY')
  assert.equal(f.db.prepare('SELECT name FROM companies WHERE id=?').get(f.company.id).name,'Empresa Inicial QA')
})
test('SEC-TOCTOU: provisioning rejects s...[truncated]