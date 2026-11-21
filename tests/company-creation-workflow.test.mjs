import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { hashPassword } from '../server/password.mjs'
import { createCompany } from '../server/admin.mjs'

async function fixture(t) {
  const db=openDatabase(':memory:'), now=Date.now(),password='company-flow-password-123!'
  const digest=await hashPassword(password)
  const ids={owner:randomUUID(),admin:randomUUID(),viewer:randomUUID(),outsider:randomUUID()}
  const add=db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)')
  add.run(ids.owner,'owner@companyflow.test',digest,'superadmin','owner',now,now)
  add.run(ids.admin,'admin@companyflow.test',digest,'superadmin','admin',now,now)
  add.run(ids.viewer,'viewer@companyflow.test',digest,'superadmin','viewer',now,now)
  add.run(ids.outsider,'outsider@companyflow.test',digest,'user','viewer',now,now)
  const config={mode:'test',origin:'http://localhost:5173',encryptionKey:randomBytes(32),trustedProxyIp:''}
  const server=createApiServer({db,config})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close()})
  const base='http://127.0.0.1:'+server.address().port
  async function call(path,method='GET',body,cookie,origin=config.origin) {
    const headers={}
    if(cookie)headers.Cookie=cookie
    if(method!=='GET')headers.Origin=origin
    if(body!==undefined)headers['Content-Type']='application/json'
    const response=await fetch(base+path,{method,headers,
      body:body===undefined?undefined:JSON.stringify(body)})
    return {status:response.status,body:await response.json().catch(()=>null),
      cookie:response.headers.get('set-cookie')?.split(';')[0]}
  }
  async function login(email){
    const response=await call('/api/auth/login','POST',{email,password})
    assert.equal(response.status,200)
    return response.cookie
  }
  return {db,ids,config,call,
    owner:await login('owner@companyflow.test'),
    admin:await login('admin@companyflow.test'),
    viewer:await login('viewer@companyflow.test'),
    outsider:await login('outsider@companyflow.test')}
}
const create=(f,body={},cookie=f.owner,origin=f.config.origin)=>
  f.call('/api/admin/companies','POST',{name:'Bella Pizza',platform:'food',idempotencyKey:randomUUID(),...body},cookie,origin)

test('real plan catalog is readable only by Superadmin',async t=>{
  const f=await fixture(t)
  assert.equal((await f.call('/api/admin/billing/plans')).status,401)
  assert.equal((await f.call('/api/admin/billing/plans','GET',undefined,f.outsider)).status,403)
  const result=await f.call('/api/admin/billing/plans','GET',undefined,f.owner)
  assert.equal(result.status,200)
  assert.ok(['core','pro','prime'].every(code=>result.body.plans.some(p=>p.code===code&&!p.archived)))
  assert.equal((await f.call('/api/admin/billing/plans','GET',undefined,f.admin)).status,200)
})

test('selected Pro plan creates an atomic 14-day evaluation, idempotent across retries',async t=>{
  const f=await fixture(t),key=randomUUID(),start=Date.now()
  const first=await create(f,{planCode:'pro',idempotencyKey:key})
  assert.equal(first.status,201)
  assert.equal(first.body.company.platform,'food')
  assert.equal(first.body.company.setupStatus,'ready')
  assert.equal(first.body.initialTrial.planCode,'pro')
  assert.equal(first.body.initialTrial.status,'trialing')
  assert.ok(first.body.initialTrial.endsAt>=start+14*86400000)
  assert.ok(first.body.initialTrial.endsAt<=Date.now()+14*86400000)
  const id=first.body.company.id
  const sub=f.db.prepare('SELECT plan_code,plan_version_id,status,source,period_end FROM billing_subscriptions WHERE company_id=?').get(id)
  assert.equal(sub.plan_code,'pro')
  assert.ok(sub.plan_version_id>0)
  assert.equal(sub.status,'trialing')
  assert.equal(sub.source,'trial')
  assert.equal(sub.period_end,first.body.initialTrial.endsAt)
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM billing_events WHERE company_id=? AND event='subscription.trial_started'").get(id).n,1)
  const replay=await create(f,{planCode:'pro',idempotencyKey:key})
  assert.equal(replay.status,200)
  assert.equal(replay.body.replayed,true)
  assert.equal(replay.body.company.id,id)
  assert.deepEqual(replay.body.initialTrial,first.body.initialTrial)
  assert.equal(replay.body.ownerInvitation,undefined)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM companies').get().n,1)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM billing_subscriptions').get().n,1)
  assert.equal((await create(f,{planCode:'prime',idempotencyKey:key})).status,409)
})

test('initial trial notifies eligible platform owners exactly once on creation and replay',async t=>{
  const f=await fixture(t), now=Date.now(), owner2=randomUUID(), muted=randomUUID()
  const add=f.db.prepare("INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,'superadmin','owner',?,?)")
  add.run(owner2,'owner2@companyflow.test','unused',now,now)
  add.run(muted,'muted@companyflow.test','unused',now,now)
  f.db.prepare('INSERT INTO platform_notification_preferences(user_id,billing_enabled,updated_at) VALUES(?,0,?)').run(muted,now)
  const key=randomUUID()
  const first=await create(f,{planCode:'pro',idempotencyKey:key})
  assert.equal(first.status,201)
  const event=f.db.prepare("SELECT id FROM billing_events WHERE company_id=? AND event='subscription.trial_started'").get(first.body.company.id)
  const recipients=()=>f.db.prepare("SELECT recipient_id FROM platform_notifications WHERE event_key=? ORDER BY recipient_id").all('billing:'+event.id).map(row=>row.recipient_id)
  assert.deepEqual(recipients(),[f.ids.owner,owner2].sort())
  assert.equal((await create(f,{planCode:'pro',idempotencyKey:key})).status,200)
  assert.deepEqual(recipients(),[f.ids.owner,owner2].sort())
})

test('replaying a company creation omits a trial that has already expired', async t => {
  const f = await fixture(t)
  const body = { planCode: 'pro', idempotencyKey: randomUUID() }
  const first = await create(f, body)
  assert.equal(first.status, 201)
  const id = first.body.company.id
  f.db.prepare('UPDATE billing_subscriptions SET period_end=? WHERE company_id=?').run(Date.now() - 1, id)

  const replay = await create(f, body)
  assert.equal(replay.status, 200)
  assert.equal(replay.body.company.id, id)
  assert.equal(replay.body.replayed, true)
  assert.equal(replay.body.initialTrial, undefined)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM billing_events WHERE company_id=?').get(id).n, 1)
})

test('invitation bearer token is never exposed again on safe replay',async t=>{
  const f=await fixture(t),key=randomUUID()
  const body={name:'Restaurante Convite',platform:'food',idempotencyKey:key,
    planCode:'core',ownerEmail:'proprietario@exemplo.com',ownerPhone:'+5516999999999'}
  const first=await create(f,body)
  assert.equal(first.status,201)
  assert.equal(first.body.ownerInvitation.email,'proprietario@exemplo.com')
  assert.match(first.body.ownerInvitation.token,/^[A-Za-z0-9_-]{43}$/)
  assert.ok(first.body.initialTrial.endsAt>Date.now())
  const replay=await create(f,body)
  assert.equal(replay.status,200)
  assert.equal(replay.body.ownerInvitation,undefined)
  assert.deepEqual(replay.body.initialTrial,first.body.initialTrial)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM company_invitations').get().n,1)
})

test('unknown/archived plans, future products and wrong Origin are rejected',async t=>{
  const f=await fixture(t)
  assert.equal((await create(f,{planCode:'unknown'})).status,400)
  assert.equal((await create(f,{platform:'services',planCode:'core'})).status,400)
  f.db.prepare('UPDATE billing_plans SET archived_at=? WHERE code=?').run(Date.now(),'prime')
  assert.equal((await create(f,{planCode:'prime'})).status,400)
  assert.equal((await create(f,{planCode:'core'},f.owner,'https://evil.example')).status,403)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM companies').get().n,0)
})

test('only owner can activate a plan; admin may still create without license',async t=>{
  const f=await fixture(t)
  assert.equal((await create(f,{planCode:'core'},f.admin)).status,403)
  assert.equal((await create(f,{planCode:'core'},f.viewer)).status,403)
  assert.equal((await create(f,{planCode:'core'},f.outsider)).status,403)
  const admin=await create(f,{name:'Cadastro sem plano'},f.admin)
  assert.equal(admin.status,201)
  assert.equal(admin.body.initialTrial,undefined)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM billing_subscriptions').get().n,0)
  assert.equal((await create(f,{name:'Cadastro legado'})).status,201)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM billing_subscriptions').get().n,0)
})

test('SQL failure during plan enrollment rolls back company, settings and workspace',async t=>{
  const f=await fixture(t)
  f.db.exec("CREATE TRIGGER fail_trial BEFORE INSERT ON billing_subscriptions BEGIN SELECT RAISE(ABORT,'simulated failure'); END;")
  const result=await create(f,{name:'Falha de banco',planCode:'core'})
  assert.equal(result.status,500)
  for(const table of ['companies','company_settings','food_workspaces','billing_events']){
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n,0)
  }
})

test('a failure publishing the initial trial notification rolls back the whole company',async t=>{
  const f=await fixture(t)
  f.db.exec("CREATE TRIGGER fail_billing_notice BEFORE INSERT ON platform_notifications WHEN NEW.category='billing' BEGIN SELECT RAISE(ABORT,'simulated failure'); END;")
  const result=await create(f,{name:'Falha na notificação',planCode:'core'})
  assert.equal(result.status,500)
  for(const table of ['companies','company_settings','food_workspaces','billing_subscriptions','billing_events','platform_notifications']){
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n,0,table)
  }
})

test('service requires request key for initial plan assignment',async t=>{
  const f=await fixture(t)
  const result=createCompany(f.db,{id:f.ids.owner},
    {name:'Sem chave',platform:'food',planCode:'core'},f.config)
  assert.equal(result.error,'INVALID_IDEMPOTENCY_KEY')
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM companies').get().n,0)
})

test('creation and edits reject punctuation-only phone values while accepting real numbers', async t => {
  const f=await fixture(t)
  for(const badPhone of ['++++++++', '()------', '1234567', '+(---)+++', '1234567890123456']){
    const invalid=await create(f,{name:'Telefone inválido',phone:badPhone})
    assert.equal(invalid.status,400,badPhone)
    assert.equal(invalid.body.code,'INVALID_PHONE')
  }
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM companies').get().n,0)
  const valid=await create(f,{name:'Telefone válido',phone:'(17) 99999-9999'})
  assert.equal(valid.status,201)
  const id=valid.body.company.id
  assert.equal((await f.call('/api/admin/companies/'+id,'PATCH',{phone:'()------'},f.owner)).status,400)
  assert.equal((await f.call('/api/admin/companies/'+id,'PATCH',{phone:'+5516999999999'},f.owner)).status,200)
  assert.equal(f.db.prepare('SELECT phone FROM companies WHERE id=?').get(id).phone,'+5516999999999')
})

