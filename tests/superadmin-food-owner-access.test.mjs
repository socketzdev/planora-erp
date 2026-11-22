import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
import {openDatabase} from '../server/db.mjs'
import {createApiServer} from '../server/app.mjs'
import {createCompany} from '../server/admin.mjs'
import {createSession,revokeAllSessions} from '../server/store.mjs'

const uuid=()=>randomUUID()
const cmd=(value)=>({...value,idempotencyKey:uuid()})

async function fixture(t){
  const db=openDatabase(':memory:'),now=Date.now()
  const ids={admin:uuid(),viewer:uuid(),member:uuid()}
  const insert=db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)')
  insert.run(ids.admin,'admin@food-owner.test','unused','superadmin','owner',now,now)
  insert.run(ids.viewer,'viewer@food-owner.test','unused','superadmin','viewer',now,now)
  insert.run(ids.member,'member@food-owner.test','unused','user','viewer',now,now)
  const first=createCompany(db,{id:ids.admin},{name:'Restaurante Primeiro'}).company.id
  const second=createCompany(db,{id:ids.admin},{name:'Restaurante Segundo'}).company.id
  const plan=db.prepare("SELECT id FROM billing_plan_versions WHERE code='core' AND version=1").get().id
  const billing=db.prepare("INSERT INTO billing_subscriptions(company_id,plan_code,plan_version_id,status,source,period_end,created_at,updated_at) VALUES(?,'core',?,'active','courtesy',?,?,?)")
  billing.run(first,plan,now+86400000,now,now)
  billing.run(second,plan,now+86400000,now,now)
  const config={mode:'test',origin:'http://localhost:5173',encryptionKey:randomBytes(32),trustedProxyIp:''}
  const server=createApiServer({db,config})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close()})
  const url='http://127.0.0.1:'+server.address().port
  const cookies=Object.fromEntries(Object.entries(ids).map(([role,id])=>[role,'planora_session='+createSession(db,id)]))
  const root=id=>'/api/tenants/'+id+'/food'
  async function call(companyId,path,role='admin',method='GET',body,scope=companyId,origin=config.origin){
    const headers={...(role?{Cookie:cookies[role]}:{}),
      ...(scope!==null?{'X-Planora-Admin-Food':scope}:{}),
      ...(method==='GET'?{}:{Origin:origin}),
      ...(body===undefined?{}:{'Content-Type':'application/json'})}
    const response=await fetch(url+root(companyId)+path,{method,headers,
      body:body===undefined?undefined:JSON.stringify(body)})
    return {status:response.status,body:await response.json().catch(()=>null)}
  }
  return {db,ids,first,second,cookies,url,config,root,call}
}

test('Abrir painel usa exatamente os dados e as APIs reais do proprietário Food',async t=>{
  const f=await fixture(t)
  assert.equal((await f.call(f.first,'/snapshot','admin','GET',undefined,null)).status,404)
  const initial=await f.call(f.first,'/snapshot')
  assert.equal(initial.status,200)
  assert.equal(initial.body.snapshot.companyId,f.first)
  assert.equal(initial.body.snapshot.role,'owner')
  assert.equal(initial.body.snapshot.summary.totalTables,0)
  const category=await f.call(f.first,'/categories','admin','POST',cmd({name:'Bebidas'}))
  assert.equal(category.status,201)
  const table=await f.call(f.first,'/tables','admin','POST',cmd({number:12}))
  assert.equal(table.status,201)
  const products=await f.call(f.first,'/products','admin','POST',cmd({
    categoryId:category.body.category.id,name:'Suco de laranja',priceCents:1200}))
  assert.equal(products.status,201)
  const snapshot=await f.call(f.first,'/snapshot')
  assert.equal(snapshot.status,200)
  assert.equal(snapshot.body.snapshot.products[0].name,'Suco de laranja')
  assert.equal(snapshot.body.snapshot.tables[0].number,12)
  assert.equal((await f.call(f.second,'/snapshot')).body.snapshot.products.length,0)
  assert.equal((await f.call(f.second,'/snapshot')).body.snapshot.tables.length,0)
  assert.ok(f.db.prepare("SELECT 1 FROM food_events WHERE company_id=? AND actor_id=?").get(f.first,f.ids.admin))
  assert.ok(f.db.prepare("SELECT 1 FROM admin_audit WHERE entity_id=? AND actor_id=? AND event='admin.food_operation'").get(f.first,f.ids.admin))
  // This privilege never creates tenant membership or unlocks tenant team APIs.
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM company_memberships WHERE user_id=?').get(f.ids.admin).n,0)
  const team=await fetch(f.url+'/api/tenants/'+f.first+'/team',{headers:{Cookie:f.cookies.admin}})
  assert.equal(team.status,404)
})

test('Escopo administrativo é explícito, por empresa, com superadmin e origem autenticados',async t=>{
  const f=await fixture(t)
  assert.equal((await f.call(f.first,'/snapshot','member')).status,403)
  assert.equal((await f.call(f.first,'/snapshot',null)).status,401)
  assert.equal((await f.call(f.first,'/snapshot','admin','GET',undefined,f.second)).status,403)
  assert.equal((await f.call(f.first,'/snapshot','admin','GET',undefined,'../../wrong')).status,403)
  assert.equal((await f.call(f.first,'/snapshot','admin','GET',undefined,null)).status,404)
  assert.equal((await f.call(f.first,'/snapshot','viewer')).status,200)
  assert.equal((await f.call(f.first,'/categories','viewer','POST',cmd({name:'Não'}))).status,403)
  assert.equal((await f.call(f.first,'/categories','admin','POST',cmd({name:'Invasão'}),f.first,'https://evil.invalid')).status,403)
  assert.equal((await f.call(f.first,'/categories','admin','POST',cmd({name:'Permitido'}))).status,201)
  f.db.prepare("UPDATE companies SET status='inactive' WHERE id=?").run(f.first)
  assert.equal((await f.call(f.first,'/snapshot')).status,404)
  f.db.prepare("UPDATE companies SET status='active' WHERE id=?").run(f.first)
  revokeAllSessions(f.db,f.ids.admin)
  assert.equal((await f.call(f.first,'/snapshot')).status,401)
})
