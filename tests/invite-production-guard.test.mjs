import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID, createHash } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import { createApiServer } from '../server/app.mjs'
import { createCompany } from '../server/admin.mjs'
import { createInvitation, teamActor } from '../server/team.mjs'
import { hashPassword } from '../server/password.mjs'
import { createTotpSecret, encryptSecret } from '../server/mfa.mjs'

async function fixture(t, mode) {
  const db=openDatabase(':memory:')
  const pass='test-safely-created-password-123!', hash=await hashPassword(pass)
  const now=Date.now(), id=randomUUID()
  const key=randomBytes(32)
  db.prepare('INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at,mfa_secret_cipher) VALUES(?,?,?,?,?,?,?)')
    .run(id,'admin@example.test',hash,'superadmin',now,now,
      mode==='production' ? encryptSecret(createTotpSecret(),key) : null)
  const company=createCompany(db,{id},{name:'Empresa de identidade'}).company.id
  const invite=createInvitation(db,teamActor(db,{id},company,true),{email:'recipient@example.test',role:'owner'}).invitation
  const origin=mode==='production'?'https://planora.example.test':'http://localhost:5173'
  const server=createApiServer({db,config:{mode,origin,encryptionKey:key,trustedProxyIp:'127.0.0.1'}})
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  t.after(async()=>{await new Promise(r=>server.close(r));db.close()})
  async function post(path,body,cookie) {
    const response=await fetch('http://127.0.0.1:'+server.address().port+path,{
      method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},
      body:JSON.stringify(body)})
    return {status:response.status,json:await response.json().catch(()=>null),
      cookie:response.headers.get('set-cookie')?.split(';')[0]}
  }
  return {db,company,invite,post,pass,hash}
}

test('production blocks new invite accounts but permits independently created logged-in account',async t=>{
  const f=await fixture(t,'production')
  const preview=await f.post('/api/team/invitations/preview',{token:f.invite.token})
  assert.equal(preview.status,200)
  assert.equal(preview.json.invitation.selfRegistrationAllowed,false)
  const rejected=await f.post('/api/team/invitations/accept',{token:f.invite.token,password:'strong-password-123!'})
  assert.equal(rejected.status,403)
  assert.equal(rejected.json.code,'INVITE_IDENTITY_VERIFICATION_REQUIRED')
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM users WHERE email=?').get('recipient@example.test').n,0)
  const tokenHash=createHash('sha256').update(f.invite.token).digest('hex')
  assert.equal(f.db.prepare('SELECT consumed_at FROM company_invitations WHERE token_hash=?').get(tokenHash).consumed_at,null)
  const id=randomUUID(),now=Date.now()
  f.db.prepare('INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)')
    .run(id,'recipient@example.test',f.hash,'user',now,now)
  const login=await f.post('/api/auth/login',{email:'recipient@example.test',password:f.pass})
  assert.equal(login.status,200)
  const accepted=await f.post('/api/team/invitations/accept',{token:f.invite.token},login.cookie)
  assert.equal(accepted.status,201)
  assert.equal(accepted.json.membership.registered,false)
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM company_memberships WHERE company_id=? AND user_id=?').get(f.company,id).n,1)
})

test('test environment preserves local invite registration for QA',async t=>{
  const f=await fixture(t,'test')
  const preview=await f.post('/api/team/invitations/preview',{token:f.invite.token})
  assert.equal(preview.json.invitation.selfRegistrationAllowed,true)
  const accepted=await f.post('/api/team/invitations/accept',{token:f.invite.token,password:'strong-password-123!'})
  assert.equal(accepted.status,201)
  assert.equal(accepted.json.membership.registered,true)
})
