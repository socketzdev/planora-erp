import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import { createApiServer } from '../server/app.mjs'
import { createSession, revokeAllSessions } from '../server/store.mjs'
import { createCompany } from '../server/admin.mjs'

async function setup(t) {
  const db = openDatabase(':memory:')
  const now = Date.now()
  const ids = {owner:randomUUID(),viewer:randomUUID(),member:randomUUID()}
  const ins = db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)')
  ins.run(ids.owner,'owner@company-panel.test','unused','superadmin','owner',now,now)
  ins.run(ids.viewer,'viewer@company-panel.test','unused','superadmin','viewer',now,now)
  ins.run(ids.member,'member@company-panel.test','unused','user','viewer',now,now)
  const config = {mode:'test',origin:'http://localhost:5173',encryptionKey:randomBytes(32),trustedProxyIp:''}
  const first = createCompany(db,{id:ids.owner},{name:'Alvorada Café',phone:'(17) 99999-1111'}).company
  const second = createCompany(db,{id:ids.owner},{name:'Outra Empresa'}).company
  const server=createApiServer({db,config})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close()})
  const cookies=Object.fromEntries(Object.entries(ids).map(([role,id])=>[role,'planora_session='+createSession(db,id)]))
  async function call(path,{role='owner',method='GET',body,origin=config.origin}={}) {
    const res=await fetch('http://127.0.0.1:'+server.address().port+path,{
      method,
      headers:{
        ...(role?{Cookie:cookies[role]}:{}),
        ...(method!=='GET'?{Origin:origin,'Content-Type':'application/json'}:{}),
      },
      body:body===undefined?undefined:JSON.stringify(body),
    })
    return {status:res.status,payload:await res.json().catch(()=>null)}
  }
  return {db,ids,first,second,call}
}

test('empresa: perfil detalhado usa ID exato, metadados reais e licença isolada', async t => {
  const f=await setup(t)
  const path='/api/admin/companies/'+f.first.id+'/details'
  const result=await f.call(path)
  assert.equal(result.status,200)
  assert.equal(result.payload.details.company.id,f.first.id)
  assert.equal(result.payload.details.company.phone,'(17) 99999-1111')
  assert.equal(result.payload.details.createdByEmail,'owner@company-panel.test')
  assert.equal(result.payload.details.isolation.settings.timezone,'America/Sao_Paulo')
  assert.equal(result.payload.details.isolation.workspace.status,'ready')
  assert.equal(result.payload.details.isolation.members.total,0)
  assert.equal(result.payload.details.subscription.status,'unassigned')
  assert.equal((await f.call('/api/admin/companies/'+f.second.id+'/details')).payload.details.company.name,'Outra Empresa')
  assert.equal((await f.call(path,{role:'viewer'})).status,200)
  assert.equal((await f.call(path,{role:'member'})).status,403)
  assert.equal((await f.call(path,{role:null})).status,401)
  assert.equal((await f.call('/api/admin/companies/'+randomUUID()+'/details')).status,404)
  assert.equal((await f.call('/api/admin/companies/not-a-uuid/details')).status,404)
  // Platform inspection is never a tenant-membership bypass.
  assert.equal((await f.call('/api/tenants/'+f.first.id+'/workspace')).status,404)
})

test('painel: administrador altera somente o fuso da empresa selecionada e audita', async t => {
  const f=await setup(t)
  const path='/api/admin/companies/'+f.first.id+'/settings'
  const rejectedOrigin=await f.call(path,{method:'PATCH',body:{timezone:'UTC'},origin:'https://evil.test'})
  assert.equal(rejectedOrigin.status,403)
  assert.equal((await f.call(path,{role:'viewer',method:'PATCH',body:{timezone:'UTC'}})).status,403)
  assert.equal((await f.call(path,{role:'member',method:'PATCH',body:{timezone:'UTC'}})).status,403)
  for(const body of [{}, {timezone:'Mars/Olympus'}, {timezone:'UTC',companyId:f.second.id},
    {timezone:123}, {timezone:'UTC '}, {timezone:'../UTC'}]) {
    const result=await f.call(path,{method:'PATCH',body})
    assert.equal(result.status,400,JSON.stringify(body))
  }
  const changed=await f.call(path,{method:'PATCH',body:{timezone:'UTC'}})
  assert.equal(changed.status,200)
  assert.equal(changed.payload.changed,true)
  assert.equal(changed.payload.settings.companyId,f.first.id)
  assert.equal(f.db.prepare('SELECT timezone FROM company_settings WHERE company_id=?').get(f.first.id).timezone,'UTC')
  assert.equal(f.db.prepare('SELECT timezone FROM company_settings WHERE company_id=?').get(f.second.id).timezone,'America/Sao_Paulo')
  const replay=await f.call(path,{method:'PATCH',body:{timezone:'UTC'}})
  assert.equal(replay.status,200)
  assert.equal(replay.payload.changed,false)
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE event='admin.company_timezone_updated' AND entity_id=?").get(f.first.id).n,1)
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM tenant_audit WHERE event='tenant.admin_timezone_changed' AND company_id=?").get(f.first.id).n,1)
  assert.equal((await f.call('/api/admin/companies/'+f.first.id+'/details')).payload.details.isolation.settings.timezone,'UTC')
})

test('painel: cadastro inativo, sessão revogada e ID inexistente falham fechados', async t => {
  const f=await setup(t)
  const path='/api/admin/companies/'+f.first.id+'/settings'
  f.db.prepare("UPDATE companies SET status='inactive' WHERE id=?").run(f.first.id)
  assert.equal((await f.call(path,{method:'PATCH',body:{timezone:'UTC'}})).status,404)
  assert.equal((await f.call('/api/admin/companies/'+f.first.id+'/details')).payload.details.company.status,'inactive')
  assert.equal((await f.call('/api/admin/companies/'+randomUUID()+'/settings',
    {method:'PATCH',body:{timezone:'UTC'}})).status,404)
  f.db.prepare("UPDATE companies SET status='active' WHERE id=?").run(f.first.id)
  revokeAllSessions(f.db,f.ids.owner)
  assert.equal((await f.call(path,{method:'PATCH',body:{timezone:'UTC'}})).status,401)
  assert.equal(f.db.prepare('SELECT timezone FROM company_settings WHERE company_id=?').get(f.first.id).timezone,'America/Sao_Paulo')
})

test('API antiga/rota ausente retorna erro JSON explicativo, nunca mensagem genérica',async t=>{
  const f=await setup(t)
  const response=await f.call('/api/admin/companies/'+f.first.id+'/food-panel/rota-inexistente')
  assert.equal(response.status,404)
  assert.equal(response.payload.code,'NOT_FOUND')
  assert.match(response.payload.message,/Rota da API não encontrada/)
  assert.match(response.payload.message,/backend/)
})
