import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { hashPassword } from '../server/password.mjs'
import { grantPlatformAdmin, revokePlatformAdmin, setPlatformAdminRole } from '../server/platform-team.mjs'

async function fixture(t) {
  const db=openDatabase(':memory:')
  const now=Date.now(),password='platform-admin-team-strong-pass-123!'
  const hash=await hashPassword(password)
  const ids={owner:randomUUID(),member:randomUUID(),other:randomUUID(),otherOwner:randomUUID()}
  const insert=db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)')
  insert.run(ids.owner,'root@example.test',hash,'superadmin','owner',now,now)
  insert.run(ids.member,'member@example.test',hash,'user','viewer',now,now)
  insert.run(ids.other,'other@example.test',hash,'user','viewer',now,now)
  insert.run(ids.otherOwner,'owner2@example.test',hash,'superadmin','owner',now,now)
  const config={mode:'test',origin:'http://localhost:5173',encryptionKey:randomBytes(32),trustedProxyIp:''}
  const server=createApiServer({config,db})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close()})
  const base='http://127.0.0.1:'+server.address().port
  async function call(path,method='GET',body,cookie,origin=config.origin){
    const headers={}
    if(cookie)headers.Cookie=cookie
    if(method!=='GET')headers.Origin=origin
    if(body!==undefined)headers['Content-Type']='application/json'
    const response=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)})
    return {status:response.status,body:await response.json().catch(()=>null),
      cookie:response.headers.get('set-cookie')?.split(';')[0]}
  }
  async function login(email,passwordOverride=password){
    const response=await call('/api/auth/login','POST',{email,password:passwordOverride})
    assert.equal(response.status,200)
    return response
  }
  return {db,ids,password,call,login}
}

test('platform team is distinct from tenant team and visible only to platform administrators',async t=>{
  const f=await fixture(t),root=await f.login('root@example.test'),member=await f.login('member@example.test')
  const listed=await f.call('/api/admin/team','GET',undefined,root.cookie)
  assert.equal(listed.status,200)
  assert.equal(listed.body.canManage,true)
  assert.equal(listed.body.myRole,'owner')
  assert.equal(listed.body.summary.owners,2)
  assert.equal(listed.body.members.length,2)
  assert.equal((await f.call('/api/admin/team','GET',undefined,member.cookie)).status,403)
  assert.equal((await f.call('/api/admin/team')).status,401)
  assert.equal(root.body.user.platformRole,'owner')
  assert.equal(member.body.user.platformRole,null)
  assert.equal((await f.call('/api/admin/team?page=0','GET',undefined,root.cookie)).status,400)
})

test('owner grants an existing account only after password and same-origin verification',async t=>{
  const f=await fixture(t),root=await f.login('root@example.test')
  const endpoint='/api/admin/team',payload={email:'member@example.test',role:'admin',password:f.password}
  assert.equal((await f.call(endpoint,'POST',payload,root.cookie,'https://evil.example')).status,403)
  assert.equal((await f.call(endpoint,'POST',{...payload,password:'wrong'},root.cookie)).status,401)
  assert.equal((await f.call(endpoint,'POST',{...payload,email:'missing@example.test'},root.cookie)).status,404)
  assert.equal((await f.call(endpoint,'POST',{...payload,role:'superadmin'},root.cookie)).status,400)
  assert.equal((await f.call(endpoint,'POST',{...payload,extra:true},root.cookie)).status,400)
  const before=await f.login('member@example.test')
  assert.equal((await f.call(endpoint,'POST',payload,root.cookie)).status,201)
  assert.equal(f.db.prepare('SELECT role,platform_role FROM users WHERE id=?').get(f.ids.member).role,'superadmin')
  assert.equal((await f.call('/api/admin/overview','GET',undefined,before.cookie)).status,401)
  const again=await f.login('member@example.test')
  assert.equal(again.body.user.platformRole,'admin')
  assert.equal((await f.call(endpoint,'POST',payload,root.cookie)).status,409)
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE event='platform.admin_granted'").get().n,1)
})

test('viewer has read-only access at API boundary, including tenant-management and company updates',async t=>{
  const f=await fixture(t),root=await f.login('root@example.test')
  const result=await f.call('/api/admin/team','POST',
    {email:'member@example.test',role:'viewer',password:f.password},root.cookie)
  assert.equal(result.status,201)
  const viewer=await f.login('member@example.test')
  assert.equal(viewer.body.user.platformRole,'viewer')
  const list=await f.call('/api/admin/team','GET',undefined,viewer.cookie)
  assert.equal(list.status,200)
  assert.equal(list.body.canManage,false)
  assert.equal((await f.call('/api/admin/overview','GET',undefined,viewer.cookie)).status,200)
  assert.equal((await f.call('/api/admin/companies','GET',undefined,viewer.cookie)).status,200)
  assert.equal((await f.call('/api/admin/companies','POST',{name:'Blocked Business'},viewer.cookie)).status,403)
  assert.equal((await f.call('/api/admin/team','POST',
    {email:'other@example.test',role:'owner',password:f.password},viewer.cookie)).status,403)
})

test('changing an admin role revokes existing sessions; admins cannot change the platform team',async t=>{
  const f=await fixture(t),root=await f.login('root@example.test')
  assert.equal((await f.call('/api/admin/team','POST',{email:'member@example.test',role:'admin',password:f.password},root.cookie)).status,201)
  const admin=await f.login('member@example.test')
  assert.equal((await f.call('/api/admin/team','POST',
    {email:'other@example.test',role:'viewer',password:f.password},admin.cookie)).status,403)
  const change='/api/admin/team/'+f.ids.member
  assert.equal((await f.call(change,'PATCH',{role:'viewer',password:f.password},root.cookie)).status,200)
  assert.equal((await f.call('/api/admin/overview','GET',undefined,admin.cookie)).status,401)
  const refreshed=await f.login('member@example.test')
  assert.equal(refreshed.body.user.platformRole,'viewer')
  assert.equal((await f.call('/api/admin/companies','POST',{name:'Denied'},refreshed.cookie)).status,403)
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE event='platform.admin_role_changed'").get().n,1)
})

test('self-modification and last active owner removal are forbidden',async t=>{
  const f=await fixture(t),root=await f.login('root@example.test')
  const self='/api/admin/team/'+f.ids.owner
  assert.equal((await f.call(self,'DELETE',{password:f.password},root.cookie)).status,403)
  assert.equal((await f.call(self,'PATCH',{role:'viewer',password:f.password},root.cookie)).status,403)
  // Another owner may be removed, but the final active owner may never be removed.
  const second='/api/admin/team/'+f.ids.otherOwner
  assert.equal((await f.call(second,'DELETE',{password:f.password},root.cookie)).status,200)
  assert.equal((await f.call(second,'DELETE',{password:f.password},root.cookie)).status,404)
  assert.equal(revokePlatformAdmin(f.db,f.ids.owner,f.ids.owner).error,'SELF_CHANGE_FORBIDDEN')
  assert.equal(setPlatformAdminRole(f.db,f.ids.owner,f.ids.owner,'viewer').error,'SELF_CHANGE_FORBIDDEN')
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='superadmin' AND platform_role='owner' AND active=1").get().n,1)
})

test('revoking a platform admin also revokes pending invitations addressed to that account',async t=>{
  const f=await fixture(t)
  const now=Date.now(),hash=randomBytes(32).toString('hex')
  // Model a pending/stale invitation that survived an earlier membership transition.
  f.db.prepare(
    'INSERT INTO platform_admin_invitations(token_hash,email,platform_role,invited_by,created_at,expires_at) VALUES(?,?,?,?,?,?)'
  ).run(hash,'owner2@example.test','viewer',f.ids.owner,now,now+86400000)
  assert.equal(revokePlatformAdmin(f.db,f.ids.owner,f.ids.otherOwner).changed,true)
  const record=f.db.prepare('SELECT revoked_at FROM platform_admin_invitations WHERE token_hash=?').get(hash)
  assert.ok(record.revoked_at!==null)
})
test('revoke only platform access, preserve tenant membership and avoid exposing secrets in audit',async t=>{
  const f=await fixture(t),root=await f.login('root@example.test')
  const created=await f.call('/api/admin/team','POST',{email:'member@example.test',role:'admin',password:f.password},root.cookie)
  assert.equal(created.status,201)
  const active=await f.login('member@example.test')
  assert.equal((await f.call('/api/admin/team/'+f.ids.member,'DELETE',{password:f.password},root.cookie)).status,200)
  assert.equal((await f.call('/api/admin/team','GET',undefined,active.cookie)).status,401)
  assert.equal(f.db.prepare('SELECT role,platform_role FROM users WHERE id=?').get(f.ids.member).role,'user')
  const events=f.db.prepare("SELECT event,details_json FROM admin_audit WHERE entity_type='platform_user' ORDER BY created_at").all()
  assert.equal(events.length,2)
  assert.equal(JSON.stringify(events).includes(f.password),false)
})

test('platform roles are additive in SQLite and direct service mutations recheck the actor',()=>{
  const dir=mkdtempSync(join(tmpdir(),'planora-platform-v11-')),file=join(dir,'db.sqlite')
  let db
  try{
    db=openDatabase(file)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM schema_migrations WHERE version=11').get().n,1)
    const now=Date.now(),owner=randomUUID(),subject=randomUUID()
    db.prepare("INSERT INTO users(id,email,password_hash,created_at,password_changed_at,role) VALUES(?,?,?,?,?,'superadmin')")
      .run(owner,'owner@unit.test','hash',now,now)
    db.prepare("INSERT INTO users(id,email,password_hash,created_at,password_changed_at,role) VALUES(?,?,?,?,?,'user')")
      .run(subject,'subject@unit.test','hash',now,now)
    assert.equal(grantPlatformAdmin(db,owner,'subject@unit.test','admin').changed,true)
    db.prepare("UPDATE users SET platform_role='viewer' WHERE id=?").run(owner)
    assert.equal(setPlatformAdminRole(db,owner,subject,'owner').error,'PLATFORM_TEAM_FORBIDDEN')
    assert.equal(revokePlatformAdmin(db,owner,subject).error,'PLATFORM_TEAM_FORBIDDEN')
    db.close()
    db=openDatabase(file)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM schema_migrations WHERE version=11').get().n,1)
    assert.equal(db.prepare('SELECT platform_role FROM users WHERE id=?').get(subject).platform_role,'admin')
  }finally{db?.close();rmSync(dir,{recursive:true,force:true})}
})
