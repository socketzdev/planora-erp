import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { createSession } from '../server/store.mjs'

async function fixture(t) {
  const db=openDatabase(':memory:'),now=Date.now()
  const users={owner:randomUUID(),admin:randomUUID(),viewer:randomUUID(),customer:randomUUID()}
  const insert=db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)')
  for(const [key,id] of Object.entries(users)) {
    insert.run(id,key+'@plan-test.invalid','unused',key==='customer'?'user':'superadmin',
      key==='customer'?'viewer':key,now,now)
  }
  const companyId=randomUUID()
  db.prepare('INSERT INTO companies(id,name,slug,created_at,created_by) VALUES(?,?,?,?,?)')
    .run(companyId,'Plan Test Restaurant','plan-test-restaurant',now,users.owner)
  const config={mode:'test',origin:'http://localhost:5173',encryptionKey:randomBytes(32),trustedProxyIp:''}
  const server=createApiServer({config,db})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close()})
  const base='http://127.0.0.1:'+server.address().port
  const cookies=Object.fromEntries(Object.entries(users).map(([k,id])=>[k,'planora_session='+createSession(db,id)]))
  async function call(path,method='GET',body,who='owner',origin=config.origin) {
    const res=await fetch(base+path,{method,headers:{
      ...(who ? {Cookie:cookies[who]} : {}),
      ...(method!=='GET' ? {Origin:origin,'Content-Type':'application/json'} : {}),
    },body:body===undefined?undefined:JSON.stringify(body)})
    return {status:res.status,data:await res.json().catch(()=>null)}
  }
  return {db,companyId,users,call}
}
const form={code:'starter-plus',name:'Starter Plus',monthlyCents:9990,annualCents:99900,
  maxUsers:6,maxTerminals:2,locations:1,features:['Controle de equipe','Relatórios de gestão']}

test('plans HTTP: authentication, mutation RBAC, versioning and non-destructive archive',async t=>{
  const f=await fixture(t)
  assert.equal((await f.call('/api/admin/billing','GET',undefined,null)).status,401)
  assert.equal((await f.call('/api/admin/billing','GET',undefined,'customer')).status,403)
  assert.equal((await f.call('/api/admin/billing/plans','POST',form,'viewer')).status,403)
  assert.equal((await f.call('/api/admin/billing/plans','POST',form,'admin')).status,403)
  const created=await f.call('/api/admin/billing/plans','POST',form)
  assert.equal(created.status,201)
  assert.equal(created.data.plan.version,1)
  assert.equal((await f.call('/api/admin/billing')).data.plans.length,4)
  const changed=await f.call('/api/admin/billing/plans/starter-plus','PATCH',{
    ...form,monthlyCents:11990,annualCents:119900,expectedVersion:1,
  })
  assert.equal(changed.status,200)
  assert.equal(changed.data.plan.version,2)
  assert.equal((await f.call('/api/admin/billing/plans/starter-plus','PATCH',{
    ...form,expectedVersion:1})).status,409)
  const archived=await f.call('/api/admin/billing/plans/starter-plus/archive','POST',{expectedVersion:2})
  assert.equal(archived.status,200)
  assert.equal(archived.data.archived,true)
  assert.equal((await f.call('/api/admin/billing')).data.plans.find(p=>p.code==='starter-plus').archived,true)
  assert.equal((await f.call('/api/admin/billing/subscriptions','POST',{
    companyId:f.companyId,planCode:'starter-plus',action:'trial',idempotencyKey:randomUUID()
  })).status,400)
})
test('plans HTTP rejects bad Origin, schema abuse and invalid update mode',async t=>{
  const f=await fixture(t)
  assert.equal((await f.call('/api/admin/billing/plans','POST',form,'owner','https://evil.test')).status,403)
  assert.equal((await f.call('/api/admin/billing/plans','POST',{...form,monthlyCents:19})).status,400)
  assert.equal((await f.call('/api/admin/billing/plans','POST',{...form,expectedVersion:1})).status,400)
  assert.equal((await f.call('/api/admin/billing/plans','POST',form)).status,201)
  assert.equal((await f.call('/api/admin/billing/plans/starter-plus','PATCH',form)).status,400)
  assert.equal((await f.call('/api/admin/billing/plans/starter-plus','PATCH',{
    ...form,code:'wrong',expectedVersion:1})).status,400)
  assert.equal((await f.call('/api/admin/billing/plans/starter-plus/archive','POST',{expectedVersion:1,other:1})).status,400)
})
test('recovery HTTP: no browser bypass or reused grace; queued notices do not send',async t=>{
  const f=await fixture(t)
  assert.equal((await f.call('/api/admin/billing/subscriptions','POST',{
    companyId:f.companyId,planCode:'core',action:'trial',idempotencyKey:randomUUID()
  })).status,200)
  const body={companyId:f.companyId,days:7,idempotencyKey:randomUUID()}
  assert.equal((await f.call('/api/admin/billing/recovery/grace','POST',body,'viewer')).status,403)
  assert.equal((await f.call('/api/admin/billing/recovery/grace','POST',body,'owner','https://evil.test')).status,403)
  const granted=await f.call('/api/admin/billing/recovery/grace','POST',body)
  assert.equal(granted.status,200)
  assert.ok(granted.data.graceUntil>Date.now())
  assert.equal((await f.call('/api/admin/billing/recovery/grace','POST',body)).status,200)
  assert.equal((await f.call('/api/admin/billing/recovery/grace','POST',{...body,idempotencyKey:randomUUID()})).status,409)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM billing_events WHERE event=?').get('subscription.grace_extended').n,1)
})
