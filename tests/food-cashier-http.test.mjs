import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes,randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { createCompany } from '../server/admin.mjs'
import { createSession } from '../server/store.mjs'
import { openDatabase } from '../server/db.mjs'

test('cashier API validates session, origin, role, partial payment and settlement before closing',async t=>{
  const db=openDatabase(':memory:')
  const now=Date.now()
  const ids={admin:randomUUID(),owner:randomUUID(),cashier:randomUUID(),waiter:randomUUID(),outside:randomUUID()}
  const insert=db.prepare('INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)')
  for(const [name,userId] of Object.entries(ids))
    insert.run(userId,name+'@food-http.test','unused',name==='admin'?'superadmin':'user',now,now)
  const companyId=createCompany(db,{id:ids.admin},{name:'Restaurante HTTP Caixa'}).company.id
  const member=db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,?,?,?)')
  for(const role of ['owner','cashier','waiter'])
    member.run(companyId,ids[role],role==='owner'?'owner':'member',role,now)
  const plan=db.prepare("SELECT id FROM billing_plan_versions WHERE code='core' AND version=1").get()
  db.prepare("INSERT INTO billing_subscriptions(company_id,plan_code,plan_version_id,status,source,period_end,created_at,updated_at) VALUES(?,'core',?,'active','courtesy',?,?,?)")
    .run(companyId,plan.id,now+86400000,now,now)
  const config={mode:'test',origin:'http://localhost:5173',encryptionKey:randomBytes(32),trustedProxyIp:''}
  const api=createApiServer({config,db})
  await new Promise(resolve=>api.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{await new Promise(resolve=>api.close(resolve));db.close()})
  const base='http://127.0.0.1:'+api.address().port
  const cookie=Object.fromEntries(Object.entries(ids).map(([name,id])=>[name,'planora_session='+createSession(db,id)]))
  const root='/api/tenants/'+companyId+'/food'
  async function request(path,role='cashier',method='GET',payload,origin=config.origin){
    const headers={Cookie:cookie[role]}
    if(method!=='GET')headers.Origin=origin
    if(payload!==undefined)headers['Content-Type']='application/json'
    const response=await fetch(base+path,{method,headers,body:payload===undefined?undefined:JSON.stringify(payload)})
    return {status:response.status,payload:await response.json().catch(()=>null)}
  }
  const cmd=body=>({...body,idempotencyKey:randomUUID()})

  assert.equal((await request(root+'/register','waiter')).status,403)
  assert.equal((await request(root+'/register','outside')).status,404)
  assert.equal((await request(root+'/register','admin')).status,404)
  assert.equal((await request(root+'/fiscal/status','cashier')).payload.fiscal.canIssue,false)
  assert.equal((await request(root+'/fiscal/status','waiter')).status,403)

  const first=cmd({openingCashCents:1000})
  assert.equal((await request(root+'/register/shifts','cashier','POST',first,'https://invalid.example')).status,403)
  const shift=await request(root+'/register/shifts','cashier','POST',first)
  assert.equal(shift.status,201)
  assert.equal((await request(root+'/register/shifts','cashier','POST',first)).payload.shift.id,shift.payload.shift.id)

  const cat=(await request(root+'/categories','owner','POST',cmd({name:'Jantar'}))).payload.category
  const product=(await request(root+'/products','owner','POST',cmd({categoryId:cat.id,name:'Pizza',priceCents:4500}))).payload.product
  const table=(await request(root+'/tables','owner','POST',cmd({number:3}))).payload.table
  const checkId=randomUUID()
  assert.equal((await request(root+'/checks','waiter','POST',cmd({checkId,tableId:table.id,guestName:'Marcelo'}))).status,201)
  const order=(await request(root+'/orders','waiter','POST',cmd({channel:'table',checkId,items:[{productId:product.id,quantity:1}],confirmed:true}))).payload.order
  const unaccepted=cmd({targetType:'check',targetId:checkId,method:'pix',amountCents:4500,confirmed:false})
  assert.equal((await request(root+'/register/payments','cashier','POST',unaccepted)).status,400)
  const payment=cmd({targetType:'check',targetId:checkId,method:'pix',amountCents:4500,confirmed:true,
    externalReference:'Operador conferiu comprovante'})
  const paid=await request(root+'/register/payments','cashier','POST',payment)
  assert.equal(paid.status,201)
  assert.equal(paid.payload.balance.remainingCents,0)
  assert.equal((await request(root+'/register/payments','cashier','POST',payment)).payload.payment.id,paid.payload.payment.id)
  assert.equal((await request(root+'/orders','waiter','POST',cmd({channel:'table',checkId,items:[{productId:product.id,quantity:1}],confirmed:true}))).status,409)
  assert.equal((await request(root+'/orders/'+order.id+'/status','owner','PATCH',cmd({status:'cancelled'}))).status,409)
  assert.equal((await request(root+'/checks/'+checkId+'/close','owner','PATCH',cmd({confirmed:true}))).status,409)
  assert.equal((await request(root+'/orders/'+order.id+'/status','owner','PATCH',cmd({status:'preparing'}))).status,200)
  assert.equal((await request(root+'/orders/'+order.id+'/status','owner','PATCH',cmd({status:'ready'}))).status,200)
  assert.equal((await request(root+'/checks/'+checkId+'/close','owner','PATCH',cmd({confirmed:true}))).status,200)
  assert.equal((await request(root+'/register','cashier')).payload.register.checks.length,0)

  const close=await request(root+'/register/shifts/'+shift.payload.shift.id+'/close','cashier','PATCH',cmd({countedCashCents:1000,confirmed:true}))
  assert.equal(close.status,200)
  assert.equal(close.payload.shift.differenceCents,0)
  assert.equal((await request(root+'/register','cashier')).payload.register.lastShifts.length,1)
})
