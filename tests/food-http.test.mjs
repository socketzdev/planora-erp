import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { createCompany } from '../server/admin.mjs'
import { openDatabase } from '../server/db.mjs'
import { createSession } from '../server/store.mjs'

test('Food HTTP routes require origin, per-company roles, active license and stable idempotency',async t=>{
  const db=openDatabase(':memory:')
  const now=Date.now()
  const ids={admin:randomUUID(),owner:randomUUID(),waiter:randomUUID(),courier:randomUUID(),outsider:randomUUID()}
  const insert=db.prepare('INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)')
  for(const [name,id] of Object.entries(ids)){
    insert.run(id,name+'@food.example','unused',name==='admin'?'superadmin':'user',now,now)
  }
  const companyId=createCompany(db,{id:ids.admin},{name:'Restaurante Fluxo'}).company.id
  const otherId=createCompany(db,{id:ids.admin},{name:'Outro Restaurante'}).company.id
  const membership=db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,?,?,?)')
  membership.run(companyId,ids.owner,'owner','owner',now)
  membership.run(companyId,ids.waiter,'member','waiter',now)
  membership.run(companyId,ids.courier,'member','courier',now)
  const plan=db.prepare("SELECT id FROM billing_plan_versions WHERE code='core' AND version=1").get().id
  db.prepare("INSERT INTO billing_subscriptions(company_id,plan_code,plan_version_id,status,source,period_end,created_at,updated_at) VALUES(?,'core',?,'active','courtesy',?,?,?)")
    .run(companyId,plan,now+86400000,now,now)
  const config={mode:'test',origin:'http://localhost:5173',encryptionKey:randomBytes(32),trustedProxyIp:''}
  const server=createApiServer({config,db})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close()})
  const url='http://127.0.0.1:'+server.address().port
  const cookies=Object.fromEntries(Object.entries(ids).map(([name,id])=>[name,'planora_session='+createSession(db,id)]))
  async function request(path,actor='owner',method='GET',body,origin=config.origin){
    const headers={Cookie:cookies[actor]}
    if(method!=='GET')headers.Origin=origin
    if(body!==undefined)headers['Content-Type']='application/json'
    const response=await fetch(url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)})
    return {status:response.status,data:await response.json().catch(()=>null)}
  }
  const root='/api/tenants/'+companyId+'/food'
  const category={name:'Cozinha',idempotencyKey:randomUUID()}
  assert.equal((await request(root+'/categories','owner','POST',category,'https://wrong.example')).status,403)
  assert.equal((await request(root+'/categories','waiter','POST',category)).status,403)
  assert.equal((await request(root+'/snapshot','outsider')).status,404)
  assert.equal((await request(root+'/snapshot','admin')).status,404)
  assert.equal((await request('/api/tenants/'+otherId+'/food/snapshot','owner')).status,404)
  const created=await request(root+'/categories','owner','POST',category)
  assert.equal(created.status,201)
  const replay=await request(root+'/categories','owner','POST',category)
  assert.equal(replay.status,201)
  assert.equal(replay.data.category.id,created.data.category.id)
  const conflict=await request(root+'/categories','owner','POST',{...category,name:'Diferente'})
  assert.equal(conflict.status,409)
  const product=await request(root+'/products','owner','POST',{categoryId:created.data.category.id,name:'Prato',priceCents:1000,idempotencyKey:randomUUID()})
  assert.equal(product.status,201)
  const catalogResponse=await request(root+'/order-catalog','courier')
  assert.equal(catalogResponse.status,200)
  assert.equal(catalogResponse.data.catalog.products[0].id,product.data.product.id)
  assert.equal((await request(root+'/order-catalog','waiter')).status,403)
  assert.equal((await request(root+'/order-catalog','outsider')).status,404)
  assert.equal((await request(root+'/expenses','courier')).status,403)
  assert.equal((await request(root+'/expenses','waiter')).status,403)
  const expensePayload={description:'Compra de ingredientes',category:'supplies',amountCents:2450,idempotencyKey:randomUUID()}
  assert.equal((await request(root+'/expenses','courier','POST',expensePayload)).status,403)
  const expenseResponse=await request(root+'/expenses','owner','POST',expensePayload)
  assert.equal(expenseResponse.status,201)
  assert.equal((await request(root+'/expenses','owner','POST',expensePayload)).data.expense.id,expenseResponse.data.expense.id)
  assert.equal((await request(root+'/expenses','owner')).data.expenses.totalCents,2450)
  assert.equal((await request(root+'/reports/7','owner')).data.report.expenses.totalCents,2450)
  assert.equal((await request(root+'/reports/7','courier')).status,403)
  const courierOrderPayload={channel:'delivery',customerName:'Cliente Delivery',
    deliveryAddress:'Rua do Restaurante, 120',items:[{productId:product.data.product.id,quantity:1}],
    confirmed:true,idempotencyKey:randomUUID()}
  const courierOrder=await request(root+'/orders','courier','POST',courierOrderPayload)
  assert.equal(courierOrder.status,201)
  assert.equal(courierOrder.data.order.totalCents,1000)
  assert.equal((await request(root+'/orders','waiter','POST',{...courierOrderPayload,idempotencyKey:randomUUID()})).status,403)
  const table=await request(root+'/tables','owner','POST',{number:12,idempotencyKey:randomUUID()})
  assert.equal(table.status,201)
  const checkPayload={checkId:randomUUID(),tableId:table.data.table.id,guestName:'João Maria',idempotencyKey:randomUUID()}
  assert.equal((await request(root+'/checks','courier','POST',checkPayload)).status,403)
  const check=await request(root+'/checks','waiter','POST',checkPayload)
  assert.equal(check.status,201)
  const payload={channel:'table',checkId:check.data.check.id,items:[{productId:product.data.product.id,quantity:2}],confirmed:true,idempotencyKey:randomUUID()}
  const order=await request(root+'/orders','waiter','POST',payload)
  assert.equal(order.status,201)
  assert.equal(order.data.order.totalCents,2000)
  const previewPath=root+'/checks/'+check.data.check.id+'/close-preview'
  assert.equal((await request(previewPath,'waiter')).status,403)
  assert.equal((await request(previewPath,'outsider')).status,404)
  const closing=await request(previewPath,'owner')
  assert.equal(closing.status,200)
  assert.equal(closing.data.preview.pendingOrders,1)
  assert.equal(closing.data.preview.totalCents,2000)
  assert.equal(closing.data.preview.canClose,false)
  assert.equal((await request(root+'/orders','waiter','POST',payload)).data.order.id,order.data.order.id)
  const snapshot=await request(root+'/snapshot','waiter')
  assert.equal(snapshot.data.snapshot.summary.occupiedTables,1)
  assert.equal(snapshot.data.snapshot.printJobs.length,0)
  const printed=await request(root+'/print-jobs/'+order.data.order.printJobId,'owner')
  assert.equal(printed.status,200)
  assert.match(printed.data.receipt.heading,/NAO FISCAL/)
  assert.equal((await request(root+'/logs','waiter')).status,403)
  assert.equal((await request(root+'/logs','owner')).status,200)
})
