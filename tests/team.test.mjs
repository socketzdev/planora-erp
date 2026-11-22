import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash,randomBytes,randomUUID } from 'node:crypto'
import { mkdtempSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApiServer } from '../server/app.mjs'
import { createCompany } from '../server/admin.mjs'
import { openDatabase } from '../server/db.mjs'
import { hashPassword } from '../server/password.mjs'
import { teamActor, createInvitation } from '../server/team.mjs'

async function fixture(t) {
  const db = openDatabase(':memory:')
  const now=Date.now()
  const password='team-fixture-strong-password-123!'
  const hash=await hashPassword(password)
  const ids={admin:randomUUID(),owner:randomUUID(),manager:randomUUID(),outsider:randomUUID()}
  const insert=db.prepare('INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)')
  for(const [name,id] of Object.entries(ids))
    insert.run(id,name+'@example.test',hash,name==='admin'?'superadmin':'user',now,now)
  const actor={id:ids.admin}
  const a=createCompany(db,actor,{name:'Bistrô Aurora'}).company.id
  const b=createCompany(db,actor,{name:'Pizzaria Neblina'}).company.id
  db.prepare(`INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at)
    VALUES(?,?,?,'owner',?)`).run(a,ids.owner,'owner',now)
  db.prepare(`INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at)
    VALUES(?,?,'member','manager',?)`).run(a,ids.manager,now)
  const config={mode:'test',origin:'http://localhost:5173',encryptionKey:randomBytes(32),trustedProxyIp:''}
  const server=createApiServer({config,db})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close()})
  const base='http://127.0.0.1:'+server.address().port
  async function call(path,method='GET',body, cookie, origin=config.origin) {
    const headers={}
    if(cookie) headers.Cookie=cookie
    if(method!=='GET') headers.Origin=origin
    if(body!==undefined) headers['Content-Type']='application/json'
    const res=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)})
    return {status:res.status,body:await res.json().catch(()=>null)}
  }
  async function login(name, pass=password) {
    const res=await fetch(base+'/api/auth/login',{method:'POST',
      headers:{Origin:config.origin,'Content-Type':'application/json'},
      body:JSON.stringify({email:name.includes('@')?name:name+'@example.test',password:pass})})
    assert.equal(res.status,200)
    return res.headers.get('set-cookie').split(';')[0]
  }
  const admin=await login('admin'),owner=await login('owner'),
    manager=await login('manager'),outsider=await login('outsider')
  const routeA='/api/tenants/'+a+'/team',routeB='/api/tenants/'+b+'/team',
    adminA='/api/admin/companies/'+a+'/team'
  return {db,ids,a,b,call,login,admin,owner,manager,outsider,routeA,routeB,adminA}
}

test('RBAC: owner manages manager/waiter/cashier, manager limited, Superadmin not automatic tenant member',async t=>{
  const f=await fixture(t)
  assert.equal((await f.call(f.routeA,'GET',undefined,f.owner)).status,200)
  assert.equal((await f.call(f.routeA,'GET',undefined,f.manager)).status,200)
  assert.equal((await f.call(f.routeA,'GET',undefined,f.outsider)).status,404)
  assert.equal((await f.call(f.routeB,'GET',undefined,f.owner)).status,404)
  assert.equal((await f.call(f.routeA,'GET',undefined,f.admin)).status,404)
  assert.equal((await f.call(f.adminA,'GET',undefined,f.admin)).status,200)
  assert.equal((await f.call(f.adminA,'GET',undefined,f.manager)).status,403)
  assert.equal((await f.call(f.routeA,'POST',{email:'new@example.test',role:'owner'},f.owner)).status,400)
  assert.equal((await f.call(f.routeA,'POST',{email:'new@example.test',role:'manager'},f.manager)).status,400)
  assert.equal((await f.call(f.routeA,'POST',{email:'new@example.test',role:'cashier'},f.manager)).status,201)
  assert.equal((await f.call(f.routeA,'POST',{email:'new@example.test',role:'waiter'},f.outsider)).status,404)
})

test('invitation preview accepts only same-origin JSON and never exposes bearer token in URL', async t => {
  const f = await fixture(t)
  const created = await f.call(f.adminA, 'POST', { email: 'preview@example.test', role: 'waiter' }, f.admin)
  assert.equal(created.status, 201)
  const token = created.body.invitation.token
  const endpoint = '/api/team/invitations/preview'
  const preview = await f.call(endpoint, 'POST', { token })
  assert.equal(preview.status, 200)
  assert.equal(preview.body.invitation.email, 'preview@example.test')
  // URL-based preview is deliberately removed: it can leak bearer tokens to proxy logs.
  assert.equal((await f.call('/api/team/invitations/' + token)).status, 404)
  assert.equal((await f.call(endpoint, 'GET')).status, 404)
  assert.equal((await f.call(endpoint, 'POST', { token }, undefined, 'https://evil.example.test')).status, 403)
  assert.equal((await f.call(endpoint, 'POST', { token }, undefined, '')).status, 403)
  assert.equal((await f.call(endpoint, 'POST', { token, extra: true })).status, 400)
  assert.equal((await f.call(endpoint, 'POST', { token: 'invalid' })).status, 400)
  // Rejected preview requests do not consume the invitation.
  assert.equal((await f.call(endpoint, 'POST', { token })).status, 200)
})

test('invitation signup is single-use, email-bound and stored only as SHA-256',async t=>{
  const f=await fixture(t)
  const created=await f.call(f.adminA,'POST',{email:'chef@example.test',role:'owner'},f.admin)
  assert.equal(created.status,201)
  const token=created.body.invitation.token
  assert.match(token,/^[A-Za-z0-9_-]{43}$/)
  const hash=createHash('sha256').update(token).digest('hex')
  const persisted=f.db.prepare('SELECT token_hash, email, consumed_at,expires_at FROM company_invitations WHERE token_hash=?').get(hash)
  assert.equal(persisted.email,'chef@example.test')
  assert.equal(persisted.consumed_at,null)
  assert.equal(JSON.stringify(f.db.prepare('SELECT * FROM company_invitations').all()).includes(token),false)
  assert.equal((await f.call('/api/team/invitations/preview','POST',{token:token})).body.invitation.companyName,'Bistrô Aurora')
  const accepted=await f.call('/api/team/invitations/accept','POST',{token,password:'strong-first-password-123!'})
  assert.equal(accepted.status,201)
  assert.equal(accepted.body.membership.role,'owner')
  assert.equal(accepted.body.membership.registered,true)
  assert.equal((await f.call('/api/team/invitations/accept','POST',{token,password:'strong-first-password-123!'})).status,404)
  assert.equal((await f.call('/api/team/invitations/preview','POST',{token:token})).status,404)
  const chef=await f.login('chef@example.test','strong-first-password-123!')
  const teams=await f.call('/api/tenants', 'GET', undefined,chef)
  assert.deepEqual(teams.body.companies.map(c=>c.id),[f.a])
  const member=f.db.prepare('SELECT permission,tenant_role FROM company_memberships WHERE company_id=? AND user_id=(SELECT id FROM users WHERE email=?)')
    .get(f.a,'chef@example.test')
  assert.equal(member.permission,'owner')
  assert.equal(member.tenant_role,'owner')
})

test('existing accounts must log in and match invitation email, without password overwrite',async t=>{
  const f=await fixture(t)
  const created=await f.call(f.adminA,'POST',{email:'outsider@example.test',role:'cashier'},f.admin)
  const token=created.body.invitation.token
  assert.equal((await f.call('/api/team/invitations/accept','POST',{token,password:'another-strong-password!'})).status,409)
  assert.equal((await f.call('/api/team/invitations/accept','POST',{token},f.manager)).status,409)
  const success=await f.call('/api/team/invitations/accept','POST',{token},f.outsider)
  assert.equal(success.status,201)
  const membership=f.db.prepare('SELECT permission,tenant_role FROM company_memberships WHERE company_id=? AND user_id=?')
    .get(f.a,f.ids.outsider)
  assert.equal(membership.permission,'member')
  assert.equal(membership.tenant_role,'cashier')
  assert.equal((await f.call(f.routeA,'GET',undefined,f.outsider)).status,404)
  assert.equal((await f.call('/api/tenants','GET',undefined,f.outsider)).body.companies[0].role,'cashier')
})

test('editing roles prevents privilege escalation, last owner removal and cross-tenant changes',async t=>{
  const f=await fixture(t)
  const ownerPath=f.adminA+'/members/'+f.ids.owner
  const managerPath=f.routeA+'/members/'+f.ids.manager
  assert.equal((await f.call(managerPath,'PATCH',{role:'owner'},f.owner)).status,403)
  assert.equal((await f.call(ownerPath,'DELETE',undefined,f.admin)).body.code,'LAST_OWNER')
  assert.equal((await f.call(f.routeA+'/members/'+f.ids.owner,'DELETE',undefined,f.manager)).status,403)
  assert.equal((await f.call(f.routeA+'/members/'+f.ids.manager,'PATCH',{role:'cashier'},f.owner)).status,200)
  assert.equal((await f.call(f.routeA+'/members/'+f.ids.manager,'PATCH',{role:'owner'},f.manager)).status,404)
  assert.equal((await f.call(f.routeA+'/members/'+f.ids.manager,'PATCH',{role:'waiter'},f.owner,'https://evil.test')).status,403)
  assert.equal((await f.call(f.routeA+'/members/'+f.ids.manager,'PATCH',{role:'waiter'},f.owner)).status,200)
  assert.equal((await f.call(f.routeA+'/members/'+f.ids.manager,'DELETE',undefined,f.owner)).status,200)
  assert.equal((await f.call(f.routeA+'/members/'+f.ids.manager,'GET',undefined,f.manager)).status,404)
  assert.equal((await f.call(f.routeB+'/members/'+f.ids.manager,'DELETE',undefined,f.owner)).status,404)
  assert.equal((await f.call(f.routeA+'/members/'+f.ids.owner,'PATCH',{role:'manager'},f.owner)).status,403)
  assert.equal((await f.call(f.routeA+'/members/'+f.ids.owner,'PATCH',{role:'manager'},f.admin)).status,404)
  assert.equal((await f.call(f.adminA+'/members/'+f.ids.owner,'PATCH',{role:'manager'},f.admin)).body.code,'LAST_OWNER')
  const audit=f.db.prepare("SELECT event FROM tenant_audit WHERE company_id=? AND event LIKE 'team.%'").all(f.a)
  assert.equal(audit.filter(e=>e.event==='team.role_changed').length,2)
  assert.equal(audit.filter(e=>e.event==='team.removed').length,1)
})

test('invite replacement, revocation, expiry and inactive company block admission',async t=>{
  const f=await fixture(t)
  const old=(await f.call(f.routeA,'POST',{email:'new2@example.test',role:'waiter'},f.owner)).body.invitation.token
  const next=(await f.call(f.routeA,'POST',{email:'new2@example.test',role:'cashier'},f.owner)).body.invitation.token
  assert.equal((await f.call('/api/team/invitations/preview','POST',{token:old})).status,404)
  assert.equal((await f.call('/api/team/invitations/preview','POST',{token:next})).status,200)
  const hash=createHash('sha256').update(next).digest('hex')
  assert.equal((await f.call(f.routeA+'/invitations/'+hash,'DELETE',undefined,f.manager)).status,200)
  assert.equal((await f.call('/api/team/invitations/preview','POST',{token:next})).status,404)
  const exp=(await f.call(f.routeA,'POST',{email:'expire@example.test',role:'waiter'},f.owner)).body.invitation.token
  f.db.prepare('UPDATE company_invitations SET expires_at=0 WHERE token_hash=?').run(createHash('sha256').update(exp).digest('hex'))
  assert.equal((await f.call('/api/team/invitations/preview','POST',{token:exp})).status,404)
  const final=(await f.call(f.routeA,'POST',{email:'late@example.test',role:'waiter'},f.owner)).body.invitation.token
  f.db.prepare("UPDATE companies SET status='inactive' WHERE id=?").run(f.a)
  assert.equal((await f.call('/api/team/invitations/preview','POST',{token:final})).status,404)
  assert.equal((await f.call(f.routeA,'GET',undefined,f.owner)).status,404)
})

test('v5 migration preserves legacy owner/member without upgrading read-only member',()=>{
  const dir=mkdtempSync(join(tmpdir(),'planora-team-v5-'))
  const path=join(dir,'data.sqlite')
  let db
  try {
    db=openDatabase(path)
    const now=Date.now(),owner=randomUUID(),viewer=randomUUID(),admin=randomUUID()
    for(const [id,name] of [[owner,'owner'],[viewer,'viewer'],[admin,'admin']])
      db.prepare('INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)')
        .run(id,name+'@example.test','legacy-hash',name==='admin'?'superadmin':'user',now,now)
    const a=createCompany(db,{id:admin},{name:'Empresa Legado'}).company.id
    db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,created_at) VALUES(?,?,?,?)').run(a,owner,'owner',now)
    db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,created_at) VALUES(?,?,?,?)').run(a,viewer,'member',now)
    // Emulate a v4 database before the v5 column and invitation table existed.
    db.exec("DELETE FROM schema_migrations WHERE version=5")
    db.exec("ALTER TABLE company_memberships DROP COLUMN tenant_role")
    db.exec("DROP TABLE company_invitations")
    db.close()
    db=openDatabase(path)
    const rows=db.prepare('SELECT user_id,permission,tenant_role FROM company_memberships WHERE company_id=? ORDER BY user_id').all(a)
    assert.equal(rows.find(x=>x.user_id===owner).tenant_role,'owner')
    assert.equal(rows.find(x=>x.user_id===viewer).tenant_role,'viewer')
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM company_invitations').get().n,0)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM schema_migrations WHERE version=5').get().n,1)
    db.close()
    db=openDatabase(path)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM schema_migrations WHERE version=5').get().n,1)
  } finally {db?.close();rmSync(dir,{recursive:true,force:true})}
})


test('manager can update scoped preferences; waiter cannot manage settings or team',async t=>{
  const f=await fixture(t)
  const settings='/api/tenants/'+f.a+'/settings'
  assert.equal((await f.call(settings,'PATCH',{timezone:'America/Manaus'},f.manager)).status,200)
  const inv=(await f.call(f.routeA,'POST',{email:'outsider@example.test',role:'waiter'},f.owner)).body.invitation.token
  assert.equal((await f.call('/api/team/invitations/accept','POST',{token:inv},f.outsider)).status,201)
  assert.equal((await f.call(settings,'PATCH',{timezone:'UTC'},f.outsider)).status,403)
  assert.equal((await f.call(f.routeA,'POST',{email:'bad@example.test',role:'cashier'},f.outsider)).status,404)
  assert.equal((await f.call(settings, 'GET', undefined,f.outsider)).body.settings.timezone,'America/Manaus')
})

test('disabled second owner does not make removing the last active owner safe',async t=>{
  const f=await fixture(t)
  const second=(await f.call(f.adminA,'POST',{email:'outsider@example.test',role:'owner'},f.admin)).body.invitation.token
  assert.equal((await f.call('/api/team/invitations/accept','POST',{token:second},f.outsider)).status,201)
  f.db.prepare('UPDATE users SET active=0 WHERE id=?').run(f.ids.outsider)
  const result=await f.call(f.adminA+'/members/'+f.ids.owner,'DELETE',undefined,f.admin)
  assert.equal(result.status,409)
  assert.equal(result.body.code,'LAST_OWNER')
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM company_memberships WHERE company_id=? AND permission='owner'").get(f.a).n,2)
})

test('stale Superadmin actor cannot create invites after role revocation or deactivation', async t => {
  const f = await fixture(t)
  const actor = teamActor(f.db, { id: f.ids.admin, role: 'superadmin' }, f.a, true)
  assert.equal(actor.role, 'superadmin')
  f.db.prepare("UPDATE users SET role='user' WHERE id=?").run(f.ids.admin)
  assert.equal(teamActor(f.db, { id: f.ids.admin, role: 'superadmin' }, f.a, true), null)
  assert.equal(createInvitation(f.db, actor, { email: 'denied@example.test', role: 'owner' }).error, 'TEAM_FORBIDDEN')
  f.db.prepare("UPDATE users SET role='superadmin', active=0 WHERE id=?").run(f.ids.admin)
  assert.equal(teamActor(f.db, { id: f.ids.admin, role: 'superadmin' }, f.a, true), null)
  assert.equal(createInvitation(f.db, actor, { email: 'denied2@example.test', role: 'owner' }).error, 'TEAM_FORBIDDEN')
  assert.equal(f.db.prepare("SELECT COUNT(*) AS total FROM company_invitations").get().total, 0)
})


test('licensed companies enforce team seats at invitation and acceptance without orphan accounts',async t=>{
  const f=await fixture(t)
  const now=Date.now()
  const plan=f.db.prepare("SELECT id FROM billing_plan_versions WHERE code='core' AND version=1").get()
  assert.ok(plan)
  f.db.prepare(
    "INSERT INTO billing_subscriptions(company_id,plan_code,plan_version_id,status,source,period_end,created_at,updated_at) " +
    "VALUES(?,'core',?,'active','courtesy',?,?,?)"
  ).run(f.a,plan.id,now+30*86_400_000,now,now)
  // Two existing members occupy two of Core's four seats.
  const invitation=await f.call(f.adminA,'POST',{email:'seat-test@example.test',role:'cashier'},f.admin)
  assert.equal(invitation.status,201)
  const token=invitation.body.invitation.token
  f.db.prepare(
    "INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) " +
    "VALUES(?,?,'member','cashier',?)"
  ).run(f.a,f.ids.outsider,now)
  const extra=randomUUID()
  f.db.prepare(
    "INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,'user',?,?)"
  ).run(extra,'seat-existing@example.test','not-a-real-hash',now,now)
  f.db.prepare(
    "INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) " +
    "VALUES(?,?,'member','cashier',?)"
  ).run(f.a,extra,now)

  const full=await f.call(f.adminA,'POST',{email:'another-seat@example.test',role:'cashier'},f.admin)
  assert.equal(full.status,409)
  assert.equal(full.body.code,'LICENSE_USER_LIMIT')
  const refused=await f.call('/api/team/invitations/accept','POST',
    {token,password:'seat-confirmation-password-123!'})
  assert.equal(refused.status,409)
  assert.equal(refused.body.code,'LICENSE_USER_LIMIT')
  assert.equal(f.db.prepare("SELECT id FROM users WHERE email='seat-test@example.test'").get(),undefined)
  const inviteHash=createHash('sha256').update(token).digest('hex')
  assert.equal(f.db.prepare('SELECT consumed_at FROM company_invitations WHERE token_hash=?').get(inviteHash).consumed_at,null)
  f.db.prepare('DELETE FROM company_memberships WHERE company_id=? AND user_id=?').run(f.a,extra)
  const accepted=await f.call('/api/team/invitations/accept','POST',
    {token,password:'seat-confirmation-password-123!'})
  assert.equal(accepted.status,201)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM company_memberships WHERE company_id=?').get(f.a).n,4)
})
