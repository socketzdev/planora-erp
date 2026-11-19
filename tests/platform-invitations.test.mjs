import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { hashPassword } from '../server/password.mjs'
import { revokePlatformAdmin } from '../server/platform-team.mjs'
import { previewPlatformInvitation } from '../server/platform-invitations.mjs'

async function fixture(t,{provider=true}={}){
  const db=openDatabase(':memory:')
  const now=Date.now(),password='platform-admin-invite-password-123!'
  const hashed=await hashPassword(password)
  const ids={owner:randomUUID(),existing:randomUUID(),stranger:randomUUID(),viewer:randomUUID(),disabled:randomUUID()}
  const insert=db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at,active) VALUES(?,?,?,?,?,?,?,?)')
  insert.run(ids.owner,'owner@planora.test',hashed,'superadmin','owner',now,now,1)
  insert.run(ids.existing,'existing@planora.test',hashed,'user','viewer',now,now,1)
  insert.run(ids.stranger,'stranger@planora.test',hashed,'user','viewer',now,now,1)
  insert.run(ids.viewer,'viewer@planora.test',hashed,'superadmin','viewer',now,now,1)
  insert.run(ids.disabled,'disabled@planora.test',hashed,'user','viewer',now,now,0)
  const sent=[]
  const config={mode:'test',origin:'http://localhost:5173',encryptionKey:randomBytes(32),trustedProxyIp:'',
    whatsapp:provider?{enabled:true,sender:async(phone,code)=>{sent.push({phone,code})}}:{enabled:false}}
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
    return {status:response.status,body:await response.json().catch(()=>null),cookie:response.headers.get('set-cookie')?.split(';')[0]}
  }
  async function login(email,passwordInput=password){
    const result=await call('/api/auth/login','POST',{email,password:passwordInput})
    assert.equal(result.status,200)
    return result
  }
  const owner=await login('owner@planora.test'),viewer=await login('viewer@planora.test'),
    existing=await login('existing@planora.test'),stranger=await login('stranger@planora.test')
  return {db,ids,config,call,login,password,owner,viewer,existing,stranger,sent}
}
const inviteUrl='/api/admin/team/invitations'
const previewUrl='/api/platform/invitations/preview'
const acceptUrl='/api/platform/invitations/accept'
const otpUrl='/api/platform/invitations/otp/start'
const codeOf=f=>f.sent.at(-1).code
const create=(f,opts={})=>f.call(inviteUrl,'POST',{email:'new@planora.test',role:'admin',
  phone:'+5516999999999',password:f.password,...opts},f.owner.cookie)

test('platform invite requires an owner, current password, exact Origin and strict JSON',async t=>{
  const f=await fixture(t)
  const request={email:'new@planora.test',role:'admin',phone:'+5516999999999',password:f.password}
  assert.equal((await f.call(inviteUrl,'GET',undefined,f.viewer.cookie)).status,403)
  assert.equal((await f.call(inviteUrl,'POST',request,f.viewer.cookie)).status,403)
  assert.equal((await f.call(inviteUrl,'POST',request,f.owner.cookie,'https://evil.test')).status,403)
  assert.equal((await f.call(inviteUrl,'POST',{...request,password:'bad'},f.owner.cookie)).status,401)
  assert.equal((await f.call(inviteUrl,'POST',{...request,extra:'hi'},f.owner.cookie)).status,400)
  assert.equal((await f.call(inviteUrl,'POST',{...request,role:'anything'},f.owner.cookie)).status,400)
  const result=await create(f)
  assert.equal(result.status,201)
  const token=result.body.invitation.token
  assert.match(token,/^[A-Za-z0-9_-]{43}$/)
  const rows=f.db.prepare('SELECT token_hash,email,otp_hash FROM platform_admin_invitations').all()
  assert.equal(rows.length,1)
  assert.equal(rows[0].token_hash,createHash('sha256').update(token).digest('hex'))
  assert.equal(rows[0].otp_hash,null)
  assert.equal(JSON.stringify(rows).includes(token),false)
  const list=await f.call(inviteUrl,'GET',undefined,f.owner.cookie)
  assert.equal(list.status,200)
  assert.equal(list.body.pending,1)
  assert.equal(list.body.invitations[0].email,'new@planora.test')
  assert.equal(list.body.invitations[0].phone,'••••9999')
  assert.equal(JSON.stringify(list.body).includes(token),false)
  assert.equal((await f.call(previewUrl,'GET')).status,404)
  assert.equal((await f.call(previewUrl,'POST',{token},undefined,'https://evil.test')).status,403)
  assert.equal((await f.call(previewUrl,'POST',{token,extra:1})).status,400)
  const preview=await f.call(previewUrl,'POST',{token})
  assert.equal(preview.body.invitation.signupAllowed,true)
  assert.equal(preview.body.invitation.existingAccount,false)
})

test('new admin verifies phone OTP, creates account and receives one authenticated session',async t=>{
  const f=await fixture(t),created=await create(f)
  const token=created.body.invitation.token
  const request=await f.call(otpUrl,'POST',{token})
  assert.equal(request.status,200)
  assert.equal(f.sent.length,1)
  assert.equal(f.sent[0].phone,'+5516999999999')
  const proposedPassword='registered-platform-admin-password-123!'
  const invalid=await f.call(acceptUrl,'POST',{token,password:proposedPassword,code:'111111'})
  assert.equal(invalid.status,403)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM users WHERE email=?').get('new@planora.test').n,0)
  const accepted=await f.call(acceptUrl,'POST',{token,password:proposedPassword,code:codeOf(f)})
  assert.equal(accepted.status,201)
  assert.equal(accepted.body.user.role,'superadmin')
  assert.equal(accepted.body.user.platformRole,'admin')
  assert.equal(accepted.body.accepted.registered,true)
  assert.ok(accepted.cookie)
  const user=f.db.prepare('SELECT id,whatsapp_phone,role,platform_role,mfa_secret_cipher FROM users WHERE email=?').get('new@planora.test')
  assert.equal(user.whatsapp_phone,'+5516999999999')
  assert.equal(user.mfa_secret_cipher,null)
  assert.equal((await f.call('/api/admin/overview','GET',undefined,accepted.cookie)).status,200)
  assert.equal((await f.call(acceptUrl,'POST',{token,password:proposedPassword,code:codeOf(f)})).status,404)
  assert.equal((await f.call(previewUrl,'POST',{token})).status,404)
  const auth=await f.login('new@planora.test',proposedPassword)
  assert.equal(auth.body.user.platformRole,'admin')
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE event='platform.invitation_accepted'").get().n,1)
})

test('account acceptance requires the invited identity, fresh password and session reissue',async t=>{
  const f=await fixture(t)
  const created=await create(f,{email:'existing@planora.test',role:'viewer',phone:undefined})
  assert.equal(created.status,201)
  const token=created.body.invitation.token
  const preview=await f.call(previewUrl,'POST',{token})
  assert.equal(preview.body.invitation.existingAccount,true)
  assert.equal(preview.body.invitation.requiresWhatsapp,false)
  assert.equal((await f.call(otpUrl,'POST',{token})).status,404)
  assert.equal((await f.call(acceptUrl,'POST',{token,password:f.password})).status,409)
  assert.equal((await f.call(acceptUrl,'POST',{token,password:f.password},f.stranger.cookie)).status,409)
  assert.equal((await f.call(acceptUrl,'POST',{token,password:'bad'},f.existing.cookie)).status,401)
  const accepted=await f.call(acceptUrl,'POST',{token,password:f.password},f.existing.cookie)
  assert.equal(accepted.status,201)
  assert.equal(accepted.body.user.platformRole,'viewer')
  assert.equal((await f.call('/api/admin/team','GET',undefined,f.existing.cookie)).status,401)
  assert.equal((await f.call('/api/admin/team','GET',undefined,accepted.cookie)).status,200)
  assert.equal((await f.call('/api/admin/companies','POST',{name:'denied'},accepted.cookie)).status,403)
})

test('reissue revokes the older token; owner can revoke pending invites',async t=>{
  const f=await fixture(t)
  const first=(await create(f)).body.invitation.token
  const next=(await create(f,{role:'viewer'})).body.invitation.token
  assert.equal((await f.call(previewUrl,'POST',{token:first})).status,404)
  assert.equal((await f.call(previewUrl,'POST',{token:next})).status,200)
  const id=createHash('sha256').update(next).digest('hex')
  assert.equal((await f.call(inviteUrl+'/'+id,'DELETE',{password:'wrong'},f.owner.cookie)).status,401)
  assert.equal((await f.call(inviteUrl+'/'+id,'DELETE',{password:f.password},f.viewer.cookie)).status,403)
  assert.equal((await f.call(inviteUrl+'/'+id,'DELETE',{password:f.password},f.owner.cookie)).status,200)
  assert.equal((await f.call(previewUrl,'POST',{token:next})).status,404)
  const records=(await f.call(inviteUrl,'GET',undefined,f.owner.cookie)).body
  assert.equal(records.invitations.filter(i=>i.status==='revoked').length,2)
  assert.equal(records.pending,0)
})

test('new accounts require phone and enabled real OTP provider, never only a link',async t=>{
  const f=await fixture(t,{provider:false})
  assert.equal((await create(f,{phone:undefined})).status,400)
  assert.equal((await create(f)).status,503)
  const old=(await create(f,{email:'existing@planora.test',phone:undefined})).body.invitation.token
  assert.equal((await f.call(previewUrl,'POST',{token:old})).body.invitation.existingAccount,true)
  const login=await f.call(acceptUrl,'POST',{token:old,password:f.password},f.existing.cookie)
  assert.equal(login.status,201)
})

test('OTP rate limit, cooldown, expiration and replay protection are enforced',async t=>{
  const f=await fixture(t),token=(await create(f)).body.invitation.token
  assert.equal((await f.call(otpUrl,'POST',{token})).status,200)
  assert.equal((await f.call(otpUrl,'POST',{token})).status,429)
  const hash=createHash('sha256').update(token).digest('hex')
  for(let attempt=0;attempt<5;attempt++){
    const invalid=await f.call(acceptUrl,'POST',{token,password:'very-strong-password-123!',code:'999999'})
    assert.equal(invalid.status,403)
  }
  assert.equal((await f.call(acceptUrl,'POST',{token,password:'very-strong-password-123!',code:codeOf(f)})).status,403)
  assert.equal(f.db.prepare('SELECT otp_attempts FROM platform_admin_invitations WHERE token_hash=?').get(hash).otp_attempts,5)
  f.db.prepare('UPDATE platform_admin_invitations SET expires_at=0 WHERE token_hash=?').run(hash)
  assert.equal((await f.call(previewUrl,'POST',{token})).status,404)
  assert.equal((await f.call(otpUrl,'POST',{token})).status,404)
})

test('already privileged accounts and stale inviters cannot grant via invitation',async t=>{
  const f=await fixture(t)
  assert.equal((await create(f,{email:'owner@planora.test',phone:undefined})).status,409)
  assert.equal((await create(f,{email:'disabled@planora.test',phone:undefined})).status,409)
  const token=(await create(f)).body.invitation.token
  f.db.prepare("UPDATE users SET platform_role='viewer' WHERE id=?").run(f.ids.owner)
  assert.equal((await f.call(previewUrl,'POST',{token})).status,404)
  assert.equal((await f.call(otpUrl,'POST',{token})).status,404)
  assert.equal(previewPlatformInvitation(f.db,token,f.config).error,'INVITE_UNAVAILABLE')
})

test('invitation lifecycle is listed and retained for audits without exposing OTP plaintext',async t=>{
  const f=await fixture(t),token=(await create(f)).body.invitation.token
  assert.equal((await f.call(otpUrl,'POST',{token})).status,200)
  const row=f.db.prepare('SELECT * FROM platform_admin_invitations LIMIT 1').get()
  assert.ok(row.otp_hash)
  assert.equal(JSON.stringify(row).includes(codeOf(f)),false)
  const activity=(await f.call('/api/admin/team','GET',undefined,f.owner.cookie)).body.activity
  assert.equal(activity[0].event,'platform.invitation_created')
  assert.equal(activity[0].targetEmail,'new@planora.test')
  assert.equal(JSON.stringify(activity).includes(token),false)
  const listing=(await f.call(inviteUrl+'?status=pending&search=new','GET',undefined,f.owner.cookie))
  assert.equal(listing.status,200)
  assert.equal(listing.body.total,1)
  assert.equal((await f.call(inviteUrl+'?status=unknown','GET',undefined,f.owner.cookie)).status,400)
  // Expired 30+ days ago is opportunistically removed on future housekeeping.
  f.db.prepare('UPDATE platform_admin_invitations SET expires_at=?').run(Date.now()-31*86400000)
  const {pruneOldData}=await import('../server/store.mjs')
  pruneOldData(f.db)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM platform_admin_invitations').get().n,0)
})
