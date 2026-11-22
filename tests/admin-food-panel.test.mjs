import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import { createApiServer } from '../server/app.mjs'
import { createCompany } from '../server/admin.mjs'
import { createSession } from '../server/store.mjs'
import { createFoodCategory, createFoodProduct, createFoodTable, openFoodCheck, submitFoodOrder } from '../server/food-operations.mjs'
import { adminFoodPanel } from '../server/admin-food-panel.mjs'

const uuid=()=>randomUUID()
const cmd=body=>({...body,idempotencyKey:uuid()})

async function fixture(t) {
  const db=openDatabase(':memory:'),now=Date.now()
  const ids={admin:uuid(),viewer:uuid(),tenant:uuid(),outsider:uuid()}
  const insert=db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)')
  for(const [name,id] of Object.entries(ids))
    insert.run(id,name+'@admin-food.test','unused',name==='admin'||name==='viewer'?'superadmin':'user',
      name==='viewer'?'viewer':name==='admin'?'owner':'viewer',now,now)
  const company=createCompany(db,{id:ids.admin},{name:'Bistrô Real'}).company
  const other=createCompany(db,{id:ids.admin},{name:'Restaurante Vazio'}).company
  db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,?,?,?)')
    .run(company.id,ids.tenant,'owner','owner',now)
  const plan=db.prepare("SELECT id FROM billing_plan_versions WHERE code='core' AND version=1").get()
  db.prepare("INSERT INTO billing_subscriptions(company_id,plan_code,plan_version_id,status,source,period_end,created_at,updated_at) VALUES(?,'core',?,'active','courtesy',?,?,?)")
    .run(company.id,plan.id,now+86400000,now,now)
  const tenant={id:ids.tenant,sessionToken:createSession(db,ids.tenant)}
  const category=createFoodCategory(db,tenant,company.id,cmd({name:'Bebidas'})).category
  const product=createFoodProduct(db,tenant,company.id,cmd({
    categoryId:category.id,name:'Suco natural',priceCents:1390
  })).product
  const table=createFoodTable(db,tenant,company.id,cmd({number:14})).table
  const check=openFoodCheck(db,tenant,company.id,cmd({checkId:uuid(),tableId:table.id,guestName:'Ana'})).check
  const order=submitFoodOrder(db,tenant,company.id,cmd({
    channel:'table',checkId:check.id,confirmed:true,items:[{productId:product.id,quantity:2}]
  })).order
  const config={mode:'test',origin:'http://localhost:5173',encryptionKey:randomBytes(32),trustedProxyIp:''}
  const server=createApiServer({config,db})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close()})
  const cookie={}
  for(const [name,id] of Object.entries(ids))cookie[name]='planora_session='+createSession(db,id)
  async function request(path,role='admin',method='GET') {
    const response=await fetch('http://127.0.0.1:'+server.address().port+path,{
      method,headers:{Cookie:cookie[role],...(method!=='GET'?{Origin:config.origin}:{})}
    })
    return {status:response.status,body:await response.json().catch(()=>null)}
  }
  return {db,company,other,ids,tenant,product,table,order,request}
}

test('Abrir painel reads real, company-scoped Food data without impersonating an owner',async t=>{
  const f=await fixture(t)
  const route='/api/admin/companies/'+f.company.id+'/food-panel'
  const result=await f.request(route)
  assert.equal(result.status,200)
  assert.equal(result.body.panel.companyId,f.company.id)
  assert.equal(result.body.panel.companyName,'Bistrô Real')
  assert.equal(result.body.panel.mode,'admin_read_only')
  assert.equal(result.body.panel.status,'ready')
  assert.equal(result.body.panel.summary.totalTables,1)
  assert.equal(result.body.panel.summary.occupiedTables,1)
  assert.equal(result.body.panel.summary.openChecks,1)
  assert.equal(result.body.panel.summary.pendingPrints,1)
  assert.equal(result.body.panel.tables[0].guestName,'Ana')
  assert.equal(result.body.panel.orders[0].totalCents,2780)
  assert.equal(result.body.panel.orders[0].customerName,'Ana')
  assert.equal(result.body.panel.products[0].name,'Suco natural')
  assert.equal(result.body.panel.orders[0].deliveryAddress,undefined)
  assert.equal(result.body.panel.sessionToken,undefined)
  // The administrator's personal session must not grant tenant mutation APIs.
  assert.equal((await f.request('/api/tenants/'+f.company.id+'/food/snapshot')).status,404)
  assert.ok(f.db.prepare("SELECT 1 FROM admin_audit WHERE actor_id=? AND entity_id=? AND event='company.food_panel_viewed'").get(f.ids.admin,f.company.id))
  const another=await f.request('/api/admin/companies/'+f.other.id+'/food-panel')
  assert.equal(another.status,200)
  assert.equal(another.body.panel.companyId,f.other.id)
  assert.equal(another.body.panel.orders.length,0)
  assert.equal(another.body.panel.tables.length,0)
})

test('Food administration inspection rejects tenant users and non-existing company IDs',async t=>{
  const f=await fixture(t)
  const route='/api/admin/companies/'+f.company.id+'/food-panel'
  assert.equal((await f.request(route,'outsider')).status,403)
  assert.equal((await f.request(route,'tenant')).status,403)
  assert.equal((await f.request(route,'viewer')).status,200)
  assert.equal((await f.request('/api/admin/companies/'+uuid()+'/food-panel')).status,404)
  assert.equal((await f.request(route,'admin','POST')).status!==200,true)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_orders WHERE company_id=?').get(f.company.id).n,1)
})

test('Admin Food panel implementation is explicitly read-only and tenant bounded',async t=>{
  const f=await fixture(t)
  const panel=adminFoodPanel(f.db,f.company.id)
  assert.equal(panel.mode,'admin_read_only')
  assert.equal(panel.summary.totalProducts,1)
  assert.equal(panel.printJobs.length,1)
  assert.equal(panel.printJobs[0].customerName,'Ana')
  assert.equal(panel.tables[0].number,14)
  assert.equal(panel.tables[0].openedAt>0,true)
})
