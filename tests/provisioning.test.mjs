import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes,randomUUID } from 'node:crypto'
import { mkdtempSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../server/db.mjs'
import { createCompany } from '../server/admin.mjs'
import { createApiServer } from '../server/app.mjs'
import { hashPassword } from '../server/password.mjs'
import { provisionWorkspace, workspaceStatus } from '../server/provisioning.mjs'

async function fixture(t) {
  const db=openDatabase(':memory:')
  const now=Date.now()
  const password='workspace-tests-strong-password-123!'
  const passwordHash=await hashPassword(password)
  const ids={admin:randomUUID(),owner:randomUUID(),other:randomUUID()}
  for(const [role,id] of Object.entries(ids))
    db.prepare('INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)')
      .run(id,role+'@example.test',passwordHash,role==='admin'?'superadmin':'user',now,now)
  const config={mode:'test',origin:'http://localhost:5173',encryptionKey:randomBytes(32),trustedProxyIp:''}
  const server=createApiServer({config,db})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close()})
  const base='http://127.0.0.1:'+server.address().port
  async function request(path,method='GET',body,cookie,origin=config.origin) {
    const headers={}
    if(cookie) headers.Cookie=cookie
    if(method!=='GET') headers.Origin=origin
    if(body!==undefined) headers['Content-Type']='application/json'
    const response=await fetch(base+path,{
      method,headers,body:body===undefined?undefined:JSON.stringify(body)})
    return {status:response.status,body:await response.json().catch(()=>null)}
  }
  async function login(role) {
    const response=await fetch(base+'/api/auth/login',{method:'POST',
      headers:{'Content-Type':'application/json',Origin:config.origin},
      body:JSON.stringify({email:role+'@example.test',password})})
    assert.equal(response.status,200)
    return response.headers.get('set-cookie').split(';')[0]
  }
  return {db,ids,request,admin:await login('admin'),owner:await login('owner'),other:await login('other')}
}

test('new company creation atomically provisions a real but empty workspace',async t=>{
  const f=await fixture(t)
  const created=await f.request('/api/admin/companies','POST',{name:'Bistrô da Vila',idempotencyKey:randomUUID()},f.admin)
  assert.equal(created.status,201)
  const id=created.body.company.id
  assert.equal(created.body.company.setupStatus,'ready')
  const workspace=workspaceStatus(f.db,id)
  assert.equal(workspace.status,'ready')
  assert.equal(workspace.schemaVersion,1)
  assert.deepEqual(workspace.counts,{categories:0,tables:0})
  assert.equal(workspace.attempts,1)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM company_memberships WHERE company_id=?').get(id).n,0)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_workspaces WHERE company_id=?').get(id).n,1)
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE entity_id=? AND event='admin.company_workspace_provisioned'").get(id).n,1)
  assert.equal((await f.request('/api/tenants/'+id+'/workspace','GET',undefined,f.admin)).status,404)
  assert.equal((await f.request('/api/tenants/'+id+'/workspace','GET',undefined,f.other)).status,404)
  assert.equal((await f.request('/api/admin/companies/'+id+'/isolation','GET',undefined,f.admin)).body.isolation.workspace.status,'ready')
  f.db.prepare("INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,'owner','owner',?)").run(id,f.ids.owner,Date.now())
  assert.equal((await f.request('/api/tenants/'+id+'/workspace','GET',undefined,f.owner)).body.workspace.status,'ready')
  assert.equal((await f.request('/api/admin/companies/'+id+'/provision','POST',{},f.owner)).status,403)
})

test('manual provisioning of a legacy company is idempotent, origin-checked and inactive-safe',async t=>{
  const f=await fixture(t)
  const id=randomUUID(),now=Date.now()
  f.db.prepare("INSERT INTO companies(id,name,slug,created_at,created_by) VALUES(?,?,?,?,?)")
    .run(id,'Legado','legado-'+id.slice(0,8),now,f.ids.admin)
  const url='/api/admin/companies/'+id+'/provision'
  assert.equal(workspaceStatus(f.db,id).status,'pending')
  assert.equal((await f.request(url,'POST',{},f.other)).status,403)
  assert.equal((await f.request(url,'POST',{},f.admin,'https://evil.test')).status,403)
  assert.equal((await f.request(url,'POST',{unexpected:true},f.admin)).status,400)
  assert.equal((await f.request(url,'POST',{},f.admin)).status,201)
  assert.equal((await f.request(url,'POST',{},f.admin)).body.replayed,true)
  assert.equal(f.db.prepare('SELECT attempts FROM company_provisioning WHERE company_id=?').get(id).attempts,1)
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE entity_id=? AND event='admin.company_workspace_provisioned'").get(id).n,1)
  f.db.prepare("UPDATE companies SET status='inactive' WHERE id=?").run(id)
  assert.equal((await f.request(url,'POST',{},f.admin)).status,409)
  assert.equal((await f.request('/api/tenants/'+id+'/workspace','GET',undefined,f.owner)).status,404)
  assert.equal((await f.request('/api/admin/companies/'+randomUUID()+'/provision','POST',{},f.admin)).status,404)
})

test('failed bootstrap commits no partial rows, marks failed and retries cleanly',async t=>{
  const f=await fixture(t)
  const id=randomUUID(),now=Date.now()
  f.db.prepare("INSERT INTO companies(id,name,slug,created_at,created_by) VALUES(?,?,?,?,?)")
    .run(id,'Unidade falha','unidade-'+id.slice(0,8),now,f.ids.admin)
  f.db.exec("CREATE TRIGGER stop_workspace BEFORE INSERT ON food_workspaces BEGIN SELECT RAISE(ABORT,'simulated storage fault'); END")
  assert.throws(()=>provisionWorkspace(f.db,{id:f.ids.admin},id))
  assert.equal(f.db.prepare("SELECT setup_status FROM companies WHERE id=?").get(id).setup_status,'not_configured')
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_workspaces WHERE company_id=?').get(id).n,0)
  assert.equal(workspaceStatus(f.db,id).status,'failed')
  assert.equal(workspaceStatus(f.db,id).errorCode,'PROVISION_FAILED')
  f.db.exec('DROP TRIGGER stop_workspace')
  const result=provisionWorkspace(f.db,{id:f.ids.admin},id)
  assert.equal(result.workspace.status,'ready')
  assert.equal(result.workspace.attempts,2)
  assert.equal(result.replayed,false)
})

test('v5 to v6 reopening is additive and does not silently provision historical companies',()=>{
  const dir=mkdtempSync(join(tmpdir(),'planora-workspace-migration-'))
  const path=join(dir,'data.sqlite')
  let db
  try {
    // Start from an actual partial legacy schema, before any Food foreign keys exist.
    db=new DatabaseSync(path)
    db.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, password_changed_at INTEGER NOT NULL,
        mfa_secret_cipher TEXT, mfa_pending_cipher TEXT, mfa_pending_until INTEGER,
        mfa_last_step INTEGER NOT NULL DEFAULT -1, role TEXT NOT NULL DEFAULT 'user'
      );
      CREATE TABLE companies (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, phone TEXT,
        platform TEXT NOT NULL DEFAULT 'food', status TEXT NOT NULL DEFAULT 'active',
        created_at INTEGER NOT NULL, created_by TEXT NOT NULL REFERENCES users(id)
      );
      CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY,description TEXT NOT NULL,applied_at INTEGER NOT NULL);
    `)
    const now=Date.now(),admin=randomUUID(),id=randomUUID()
    const record=db.prepare("INSERT INTO schema_migrations VALUES(?, 'Legacy fixture', ?)")
    for (const version of [1,2,3,4,5]) record.run(version,now)
    db.prepare("INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,'superadmin',?,?)")
      .run(admin,'legacy-admin@example.test','test-hash',now,now)
    db.prepare("INSERT INTO companies(id,name,slug,created_at,created_by) VALUES(?,?,?,?,?)")
      .run(id,'Legado Real','legado-real',now,admin)
    db.close();db=openDatabase(path)
    assert.equal(workspaceStatus(db,id).status,'pending')
    assert.equal(db.prepare('SELECT name FROM companies WHERE id=?').get(id).name,'Legado Real')
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM schema_migrations WHERE version=6').get().n,1)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM food_workspaces').get().n,0)
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
    assert.throws(()=>db.prepare("INSERT INTO food_categories(company_id,id,name,created_at) VALUES(?,?,?,?)").run(id,randomUUID(),'Invalid',now),/FOREIGN KEY/)
    const ws=provisionWorkspace(db,{id:admin},id)
    assert.equal(ws.workspace.status,'ready')
    db.close();db=openDatabase(path)
    assert.equal(workspaceStatus(db,id).status,'ready')
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM schema_migrations WHERE version=6').get().n,1)
  } finally { db?.close();rmSync(dir,{recursive:true,force:true}) }
})

test('late failure cannot revert a successful concurrent workspace provisioning', async t => {
  const f = await fixture(t)
  const id = randomUUID(), now = Date.now()
  f.db.prepare('INSERT INTO companies(id,name,slug,created_at,created_by) VALUES(?,?,?,?,?)')
    .run(id, 'Concorrência', 'race-' + id.slice(0,8), now, f.ids.admin)
  const originalPrepare = f.db.prepare.bind(f.db)
  const originalExec = f.db.exec.bind(f.db)
  let injected = false, winner
  f.db.prepare = sql => {
    if (!injected && String(sql).includes('INSERT OR IGNORE INTO food_workspaces')) {
      injected = true
      throw new Error('simulated transient failure')
    }
    return originalPrepare(sql)
  }
  f.db.exec = sql => {
    const result = originalExec(sql)
    if (sql === 'ROLLBACK' && injected && !winner) {
      // The other actor wins before the original failure handler executes.
      winner = provisionWorkspace(f.db, {id:f.ids.admin}, id)
    }
    return result
  }
  try {
    assert.throws(() => provisionWorkspace(f.db, {id:f.ids.admin}, id), /simulated transient failure/)
    assert.equal(winner.workspace.status, 'ready')
    assert.equal(workspaceStatus(f.db,id).status, 'ready')
    assert.equal(f.db.prepare('SELECT setup_status FROM companies WHERE id=?').get(id).setup_status, 'ready')
    assert.equal(f.db.prepare('SELECT status FROM company_provisioning WHERE company_id=?').get(id).status, 'ready')
  } finally {
    f.db.prepare = originalPrepare
    f.db.exec = originalExec
  }
})
