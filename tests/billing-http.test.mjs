import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { createSession, revokeAllSessions } from '../server/store.mjs'
import { accessForCompany } from '../server/subscriptions.mjs'

async function fixture(t) {
  const db = openDatabase(':memory:')
  const now = Date.now()
  const people = {owner:randomUUID(),admin:randomUUID(),viewer:randomUUID(),member:randomUUID()}
  const insert = db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)')
  for(const [role,id] of Object.entries(people)) {
    insert.run(id,role+'@billing.test','unused',role==='member'?'user':'superadmin',
      role==='member'?'viewer':role,now,now)
  }
  const companyId = randomUUID()
  db.prepare('INSERT INTO companies(id,name,slug,created_at,created_by) VALUES(?,?,?,?,?)')
    .run(companyId,'Restaurante HTTP','restaurante-http',now,people.owner)
  const config={mode:'test',origin:'http://localhost:5173',encryptionKey:randomBytes(32),trustedProxyIp:''}
  const server=createApiServer({config,db})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close()})
  const base='http://127.0.0.1:'+server.address().port
  const sessions={}
  for(const [name,id] of Object.entries(people)) sessions[name]=createSession(db,id)
  function cookie(name) {return 'planora_session='+sessions[name]}
  async function call(path,method='GET',body=null,who='owner',origin=config.origin) {
    const response=await fetch(base+path,{method,headers:{
      ...(who?{Cookie:cookie(who)}:{}),
      ...(method!=='GET'?{Origin:origin,'Content-Type':'application/json'}:{}),
    },body:body===null?undefined:JSON.stringify(body)})
    return {status:response.status,body:await response.json().catch(()=>null)}
  }
  return {db,config,base,sessions,people,companyId,call,cookie}
}

test('billing HTTP is authenticated, owner-only for mutations and no fake MRR',async t=>{
  const f=await fixture(t)
  const noAuth=await f.call('/api/admin/billing','GET',null,null)
  assert.equal(noAuth.status,401)
  assert.equal((await f.call('/api/admin/billing','GET',null,'member')).status,403)
  const viewer=await f.call('/api/admin/billing','GET',null,'viewer')
  assert.equal(viewer.status,200)
  assert.equal(viewer.body.summary.paidMrrCents,0)
  assert.equal(viewer.body.companies[0].subscription.status,'unassigned')
  const grant={companyId:f.companyId,planCode:'pro',action:'trial',idempotencyKey:randomUUID()}
  assert.equal((await f.call('/api/admin/billing/subscriptions','POST',grant,'viewer')).status,403)
  assert.equal((await f.call('/api/admin/billing/subscriptions','POST',grant,'admin')).status,403)
  const created=await f.call('/api/admin/billing/subscriptions','POST',grant)
  assert.equal(created.status,200)
  assert.equal(created.body.subscription.status,'trialing')
  assert.equal((await f.call('/api/admin/billing/subscriptions','POST',grant)).status,200)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS total FROM billing_events').get().total,1)
  assert.equal(accessForCompany(f.db,f.companyId).canWrite,true)
  assert.equal((await f.call('/api/admin/billing')).body.summary.paidMrrCents,0)
})

test('billing mutation rejects forged origin, unknown company and reused idempotency key',async t=>{
  const f=await fixture(t)
  const key=randomUUID()
  const body={companyId:f.companyId,planCode:'core',action:'courtesy',idempotencyKey:key}
  assert.equal((await f.call('/api/admin/billing/subscriptions','POST',body,'owner','https://evil.test')).status,403)
  assert.equal((await f.call('/api/admin/billing/subscriptions','POST',{...body,companyId:randomUUID()})).status,404)
  assert.equal((await f.call('/api/admin/billing/subscriptions','POST',body)).status,200)
  assert.equal((await f.call('/api/admin/billing/subscriptions','POST',{...body,action:'trial'})).status,409)
  assert.equal((await f.call('/api/admin/billing/subscriptions','POST',{...body,planCode:'not-a-plan',idempotencyKey:randomUUID()})).status,400)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS total FROM billing_events').get().total,1)
})

test('starting a first trial cannot replace an active courtesy license', async t => {
  const f = await fixture(t)
  const path = '/api/admin/billing/subscriptions'
  const courtesy = await f.call(path, 'POST', {
    companyId: f.companyId, planCode: 'prime', action: 'courtesy', idempotencyKey: randomUUID(),
  })
  assert.equal(courtesy.status, 200)
  const trial = await f.call(path, 'POST', {
    companyId: f.companyId, planCode: 'core', action: 'trial', idempotencyKey: randomUUID(),
  })
  assert.equal(trial.status, 409)
  assert.equal(trial.body.code, 'LICENSE_ALREADY_ACTIVE')
  assert.deepEqual(accessForCompany(f.db, f.companyId), courtesy.body.subscription)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM billing_events').get().n, 1)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM billing_actions').get().n, 1)
})

test('repeating a cancellation with a new key keeps the original cancellation and audit', async t => {
  const f = await fixture(t)
  const path = '/api/admin/billing/subscriptions'
  const base = { companyId: f.companyId, planCode: 'pro' }
  assert.equal((await f.call(path, 'POST', {
    ...base, action: 'courtesy', idempotencyKey: randomUUID(),
  })).status, 200)
  const cancel = { ...base, action: 'cancel', idempotencyKey: randomUUID() }
  const first = await f.call(path, 'POST', cancel)
  assert.equal(first.status, 200)
  assert.deepEqual(await f.call(path, 'POST', cancel), first)

  const duplicate = await f.call(path, 'POST', { ...cancel, idempotencyKey: randomUUID() })
  assert.equal(duplicate.status, 409)
  assert.equal(duplicate.body.code, 'SUBSCRIPTION_CANCELED')
  assert.deepEqual(accessForCompany(f.db, f.companyId), first.body.subscription)
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM billing_events WHERE event='subscription.canceled'").get().n, 1)
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM platform_notifications WHERE title='Licença cancelada'").get().n, 1)
})

test('recovery rejects non-string identifiers as invalid input', async t => {
  const f = await fixture(t)
  const path = '/api/admin/billing/recovery/grace'
  const body = { companyId: f.companyId, idempotencyKey: randomUUID(), days: 7 }
  for (const field of ['companyId', 'idempotencyKey']) {
    const result = await f.call(path, 'POST', { ...body, [field]: [body[field]] })
    assert.equal(result.status, 400)
    assert.equal(result.body.code, 'INVALID_RECOVERY')
  }
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM billing_actions').get().n, 0)
})

test('role demotion and logout-all invalidate billing writes using existing cookie',async t=>{
  const f=await fixture(t)
  f.db.prepare("UPDATE users SET platform_role='viewer' WHERE id=?").run(f.people.owner)
  let body={companyId:f.companyId,planCode:'core',action:'trial',idempotencyKey:randomUUID()}
  assert.equal((await f.call('/api/admin/billing/subscriptions','POST',body)).status,403)
  f.db.prepare("UPDATE users SET platform_role='owner' WHERE id=?").run(f.people.owner)
  revokeAllSessions(f.db,f.people.owner)
  body={...body,idempotencyKey:randomUUID()}
  assert.equal((await f.call('/api/admin/billing/subscriptions','POST',body)).status,401)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS total FROM billing_subscriptions').get().total,0)
})

test('read pagination and empty search reject unsafe filters',async t=>{
  const f=await fixture(t)
  assert.equal((await f.call('/api/admin/billing?page=0')).status,400)
  assert.equal((await f.call('/api/admin/billing?limit=500')).status,400)
  assert.equal((await f.call('/api/admin/billing?search=Restaurante')).body.total,1)
  assert.equal((await f.call('/api/admin/billing?search=Inexistente')).body.total,0)
})

test('billing accepts explicit numeric pagination used by the Superadmin', async t => {
  const f = await fixture(t)
  const insert = f.db.prepare('INSERT INTO companies(id,name,slug,created_at,created_by) VALUES(?,?,?,?,?)')
  for (let i = 0; i < 26; i++)
    insert.run(randomUUID(), `Empresa ${i}`, `empresa-pagina-${i}`, Date.now(), f.people.owner)

  const first = await f.call('/api/admin/billing?page=1&limit=25')
  assert.equal(first.status, 200)
  assert.equal(first.body.companies.length, 25)
  assert.equal(first.body.total, 27)
  const next = await f.call('/api/admin/billing?page=2&limit=25')
  assert.equal(next.status, 200)
  assert.equal(next.body.page, 2)
  assert.equal(next.body.companies.length, 2)
  assert.equal((await f.call('/api/admin/billing?page=01&limit=25')).status, 400)
  assert.equal((await f.call('/api/admin/billing?page=1&limit=2e1')).status, 400)
})


test('manual suspension verifies owner and origin, and returns a conflict for an ineligible license', async t => {
  const f = await fixture(t)
  const path = '/api/admin/billing/subscriptions'
  const body = {companyId:f.companyId, planCode:'pro', action:'suspend', idempotencyKey:randomUUID()}
  const license = await f.call(path, 'POST', {...body, action:'courtesy', idempotencyKey:randomUUID()})
  assert.equal(license.status, 200)
  assert.equal((await f.call(path, 'POST', body, 'admin')).status, 403)
  assert.equal((await f.call(path, 'POST', body, 'owner', 'https://other.test')).status, 403)
  const result = await f.call(path, 'POST', body)
  assert.equal(result.status, 200)
  assert.deepEqual(result.body.subscription, {...license.body.subscription, status:'suspended', canWrite:false})
  assert.deepEqual(await f.call(path, 'POST', body), result)
  const repeat = await f.call(path, 'POST', {...body, idempotencyKey:randomUUID()})
  assert.equal(repeat.status, 409)
  assert.equal(repeat.body.code, 'SUBSCRIPTION_NOT_SUSPENDABLE')
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM platform_notifications WHERE title='Licença suspensa manualmente'").get().n, 1)
})
