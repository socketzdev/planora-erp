import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { createCompany } from '../server/admin.mjs'
import { openDatabase } from '../server/db.mjs'
import { createSession } from '../server/store.mjs'

test('food inventory HTTP enforces Origin, tenant membership, idempotency and stock on order confirmation',async t=>{
  const db=openDatabase(':memory:'),now=Date.now()
  const ids={admin:randomUUID(),owner:randomUUID(),waiter:randomUUID(),outsider:randomUUID()}
  const users=db.prepare('INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)')
  for(const [name,id] of Object.entries(ids))
    users.run(id,name+'@inventory-http.test','unused',name==='admin'?'superadmin':'user',now,now)
  const companyId=createCompany(db,{id:ids.admin},{name:'Restaurante HTTP Estoque'}).company.id
  const otherId=createCompany(db,{id:ids.admin},{name:'Outro Restaurante'}).company.id
  const memberships=db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,?,?,?)')
  memberships.run(companyId,ids.owner,'owner','owner',now)
  memberships.run(companyId,ids.waiter,'member','waiter',now)
  const plan=db.prepare("SELECT id FROM billing_plan_versions WHERE code='core' AND version=1").get()
  db.prepare("INSERT INTO billing_subscriptions(company_id,plan_code,plan_version_id,status,source,period_end,created_at,updated_at) VALUES(?,'core',?,'active','courtesy',?,?,?)")
    .run(companyId,plan.id,now+86400000,now,now)
  const config={mode:'test',origin:'http://localhost:5173',encryptionKey:randomBytes(32),trustedProxyIp:''}
  const server=createApiServer({config,db})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close()})
  const url='http://127.0.0.1:'+server.address().port
  const cookies=Object.fromEntries(Object.entries(ids).map(([name,id])=>[name,'planora_session='+createSession(db,id)]))
  async function request(path,role='owner',method='GET',payload,origin=config.origin){
    const headers={Cookie:cookies[role]}
    if(method!=='GET')headers.Origin=origin
    if(payload!==undefined)headers['Content-Type']='application/json'
    const response=await fetch(url+path,{method,headers,
      body:payload===undefined?undefined:JSON.stringify(payload)})
    return{status:response.status,body:await response.json().catch(()=>null)}
  }
  const cmd=body=>({...body,idempotencyKey:randomUUID()})
  const root='/api/tenants/'+companyId+'/food'
  assert.equal((await request(root+'/inventory','waiter')).status,403)
  assert.equal((await request(root+'/inventory','outsider')).status,404)
  assert.equal((await request(root+'/reports/7','admin')).status,404)
  assert.equal((await request('/api/tenants/'+otherId+'/food/inventory','owner')).status,404)
  assert.equal((await request(root+'/reports/5')).status,400)
  assert.equal((await request(root+'/inventory/items','owner','POST',cmd({name:'Queijo',unit:'g',minimumQuantity:50}),'https://evil.invalid')).status,403)

  const create=cmd({name:'Queijo',unit:'g',minimumQuantity:50})
  const first=await request(root+'/inventory/items','owner','POST',create)
  assert.equal(first.status,201)
  const again=await request(root+'/inventory/items','owner','POST',create)
  assert.equal(again.body.item.id,first.body.item.id)
  const itemId=first.body.item.id
  assert.equal((await request(root+'/inventory/items/'+itemId+'/adjust','waiter','POST',cmd({delta:500,reason:'purchase',note:'Compra recebida'}))).status,403)
  assert.equal((await request(root+'/inventory/items/'+itemId+'/adjust','owner','POST',cmd({delta:500,reason:'purchase',note:'Compra recebida'}))).status,201)
  const category=(await request(root+'/categories','owner','POST',cmd({name:'Lanches'}))).body.category
  const product=(await request(root+'/products','owner','POST',cmd({categoryId:category.id,name:'Sanduíche',priceCents:1500}))).body.product
  const recipe=cmd({stockItemId:itemId,quantityPerUnit:300})
  assert.equal((await request(root+'/inventory/products/'+product.id+'/ingredient','owner','PATCH',recipe)).status,200)
  assert.equal((await request(root+'/inventory/products/'+product.id+'/ingredient','owner','PATCH',recipe)).status,200)
  assert.equal((await request(root+'/inventory/products/'+product.id+'/ingredient','waiter','PATCH',cmd({stockItemId:itemId,quantityPerUnit:1}))).status,403)

  const table=(await request(root+'/tables','owner','POST',cmd({number:15}))).body.table
  const checkId=randomUUID()
  assert.equal((await request(root+'/checks','waiter','POST',cmd({checkId,tableId:table.id,guestName:'Fernanda'}))).status,201)
  const orderData={channel:'table',checkId,confirmed:true,items:[{productId:product.id,quantity:2}]}
  const tooMany=await request(root+'/orders','waiter','POST',cmd(orderData))
  assert.equal(tooMany.status,409)
  // One unit is available but the two-unit order is correctly rejected.
  assert.equal((await request(root+'/snapshot','waiter')).body.snapshot.products[0].stockAvailable,1)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM food_print_jobs WHERE company_id=?').get(companyId).n,0)
  assert.equal((await request(root+'/inventory/items/'+itemId+'/adjust','owner','POST',cmd({delta:200,reason:'purchase',note:'Reposição adicional'}))).status,201)
  const accepted=await request(root+'/orders','waiter','POST',cmd(orderData))
  assert.equal(accepted.status,201)
  assert.equal((await request(root+'/inventory')).body.inventory.items[0].quantity,100)
  const report=await request(root+'/reports/7')
  assert.equal(report.body.report.orders.accepted,1)
  assert.equal(report.body.report.orders.totalCents,3000)
  assert.equal(report.body.report.payments.totalCents,0)
  assert.equal((await request(root+'/reports/7','waiter')).status,403)
  assert.equal((await request(root+'/orders/'+accepted.body.order.id+'/status','owner','PATCH',cmd({status:'cancelled'}))).status,200)
  assert.equal((await request(root+'/inventory')).body.inventory.items[0].quantity,700)
  assert.equal((await request(root+'/reports/7')).body.report.orders.accepted,0)
})
