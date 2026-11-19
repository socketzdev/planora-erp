import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import { createCompany } from '../server/admin.mjs'
import { createApiServer } from '../server/app.mjs'
import { hashPassword } from '../server/password.mjs'
import { createTotpSecret, encryptSecret, generateTotpCode } from '../server/mfa.mjs'

async function withApi(t, whatsapp = true, deliverySucceeds = true) {
  const db = openDatabase(':memory:')
  const password = 'owner-registration-strong-password'
  const adminId = randomUUID(), now = Date.now()
  db.prepare("INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)")
    .run(adminId,'admin@example.test',await hashPassword(password),'superadmin',now,now)
  const secret = createTotpSecret()
  const codes = []
  const originalFetch = globalThis.fetch
  if (whatsapp) {
    globalThis.fetch = async (url, options) => {
      if (String(url).startsWith('https://graph.facebook.com/')) {
        const payload = JSON.parse(options.body)
        codes.push({phone:'+'+payload.to,code:payload.template.components[0].parameters[0].text})
        if (!deliverySucceeds) return {ok:false,json:async()=>({error:'provider_rejected'})}
        return {ok:true,json:async()=>({messages:[{id:'test-meta-message-id'}]})}
      }
      return originalFetch(url, options)
    }
    t.after(()=>{globalThis.fetch=originalFetch})
  }
  const config = { mode:'production', origin:'https://planora.example.test',
    encryptionKey:randomBytes(32),trustedProxyIp:'',whatsapp:whatsapp?{
      enabled:true,accessToken:'test-token',phoneNumberId:'123456789',templateName:'planora_login_otp',
      language:'pt_BR',version:'v27.0'
    }:{enabled:false} }
  db.prepare("UPDATE users SET mfa_secret_cipher=? WHERE id=?").run(encryptSecret(secret,config.encryptionKey),adminId)
  const company = createCompany(db,{id:adminId},{name:'Enrolled Owner Restaurant'}).company
  const server = createApiServer({db,config})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close()})
  const base = 'http://127.0.0.1:'+server.address().port
  async function post(path, body, cookie, origin=config.origin) {
    const response=await fetch(base+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',
      ...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)})
    return {status:response.status,body:await response.json().catch(()=>null),
      cookie:response.headers.get('set-cookie')?.split(';')[0]}
  }
  const logged=await post('/api/auth/login',{email:'admin@example.test',password,
    code:generateTotpCode(secret,Math.floor(Date.now()/30000))})
  assert.equal(logged.status,200)
  async function get(path,cookie) {
    const response=await fetch(base+path,{headers:cookie?{Cookie:cookie}:{}})
    return {status:response.status,body:await response.json().catch(()=>null)}
  }
  return {db,company,post,get,adminCookie:logged.cookie,codes,password}
}

test('production first owner invitation requires WhatsApp OTP and creates only bound tenant owner',async t=>{
  const {db,company,post,get,adminCookie,codes,password}=await withApi(t)
  const url='/api/admin/companies/'+company.id+'/team'
  const created=await post(url,{email:'owner@example.test',role:'owner',phone:'+5516999999999'},adminCookie)
  assert.equal(created.status,201)
  const token=created.body.invitation.token
  const preview=await post('/api/team/invitations/preview',{token})
  assert.equal(preview.status,200)
  assert.equal(preview.body.invitation.selfRegistrationAllowed,true)
  assert.equal(preview.body.invitation.requiresWhatsappVerification,true)
  const blocked=await post('/api/team/invitations/accept',{token,password})
  assert.equal(blocked.status,403)
  const started=await post('/api/team/invitations/otp/start',{token})
  assert.equal(started.status,200)
  assert.equal(codes.length,1)
  assert.equal(codes[0].phone,'+5516999999999')
  assert.match(codes[0].code,/^\d{6}$/)
  const invalidCode=codes[0].code==='000000'?'111111':'000000'
  const wrong=await post('/api/team/invitations/accept',{token,password,code:invalidCode})
  assert.equal(wrong.status,403)
  assert.equal(db.prepare("SELECT COUNT(*) n FROM users WHERE email='owner@example.test'").get().n,0)
  const accepted=await post('/api/team/invitations/accept',{token,password,code:codes[0].code})
  assert.equal(accepted.status,201)
  assert.equal(accepted.body.membership.role,'owner')
  const owner=db.prepare("SELECT id,whatsapp_phone FROM users WHERE email='owner@example.test'").get()
  assert.equal(owner.whatsapp_phone,'+5516999999999')
  assert.equal(db.prepare('SELECT tenant_role FROM company_memberships WHERE company_id=? AND user_id=?')
    .get(company.id,owner.id).tenant_role,'owner')
  const again=await post('/api/team/invitations/accept',{token,password,code:codes[0].code})
  assert.equal(again.status,404)
  const login=await post('/api/auth/login',{email:'owner@example.test',password})
  assert.equal(login.status,200)
  assert.equal(login.body.user.role,'user')
  const tenants=await get('/api/tenants',login.cookie)
  assert.equal(tenants.status,200)
  assert.equal(tenants.body.companies.length,1)
  assert.equal(tenants.body.companies[0].id,company.id)
})

test('owner enrollment denies invalid Origin, unavailable Meta and wrong role',async t=>{
  const {db,company,post,adminCookie}=await withApi(t,false)
  const url='/api/admin/companies/'+company.id+'/team'
  const invalid=await post(url,{email:'owner@example.test',role:'owner',phone:'bad'},adminCookie)
  assert.equal(invalid.status,400)
  const created=await post(url,{email:'owner@example.test',role:'owner',phone:'+5516999999999'},adminCookie)
  assert.equal(created.status,201)
  const token=created.body.invitation.token
  const preview=await post('/api/team/invitations/preview',{token})
  assert.equal(preview.body.invitation.selfRegistrationAllowed,false)
  assert.equal((await post('/api/team/invitations/otp/start',{token})).status,503)
  assert.equal((await post('/api/team/invitations/otp/start',{token},null,'https://evil.test')).status,403)
  assert.equal((await post('/api/team/invitations/accept',{token,password:'owner-registration-strong-password',code:'123456'})).status,403)
  assert.equal(db.prepare("SELECT COUNT(*) n FROM users WHERE email='owner@example.test'").get().n,0)
})



test('company creation prepares empty workspace and first owner invite atomically',async t=>{
  const {db,post,adminCookie}=await withApi(t)
  const key=randomUUID()
  const body={name:'Another new restaurant',phone:'+5516999999998',platform:'food',
    idempotencyKey:key,ownerEmail:'owner2@example.test',ownerPhone:'+5516999999997'}
  const created=await post('/api/admin/companies',body,adminCookie)
  assert.equal(created.status,201)
  assert.equal(created.body.replayed,false)
  assert.equal(created.body.company.setupStatus,'ready')
  assert.match(created.body.ownerInvitation.token,/^[A-Za-z0-9_-]{43}$/)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM company_invitations WHERE company_id=? AND owner_phone=?')
    .get(created.body.company.id,body.ownerPhone).n,1)
  const replay=await post('/api/admin/companies',body,adminCookie)
  assert.equal(replay.status,200)
  assert.equal(replay.body.replayed,true)
  assert.equal(replay.body.ownerInvitation,undefined)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM companies WHERE request_key=?').get(key).n,1)
  const conflict=await post('/api/admin/companies',{...body,ownerEmail:'attacker@example.test'},adminCookie)
  assert.equal(conflict.status,409)
  const invalid=await post('/api/admin/companies',{name:'Bad company',ownerEmail:'bad-email'},adminCookie)
  assert.equal(invalid.status,400)
  assert.equal(db.prepare("SELECT COUNT(*) n FROM companies WHERE name='Bad company'").get().n,0)
})


test('proprietor verification refuses a number already bound to an account before contacting Meta',async t=>{
  const {db,company,post,adminCookie,codes}=await withApi(t)
  const now=Date.now(),existingId=randomUUID()
  const pwdHash=db.prepare('SELECT password_hash FROM users WHERE email=?').get('admin@example.test').password_hash
  db.prepare('INSERT INTO users(id,email,password_hash,role,whatsapp_phone,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)')
    .run(existingId,'already@example.test',pwdHash,'user','+5516999999999',now,now)
  const invite=await post('/api/admin/companies/'+company.id+'/team',
    {email:'new-owner@example.test',role:'owner',phone:'+5516999999999'},adminCookie)
  assert.equal(invite.status,201)
  const result=await post('/api/team/invitations/otp/start',{token:invite.body.invitation.token})
  assert.equal(result.status,409)
  assert.equal(result.body.code,'WHATSAPP_PHONE_IN_USE')
  assert.equal(codes.length,0)
  assert.equal(db.prepare('SELECT owner_otp_hash FROM company_invitations WHERE email=?')
    .get('new-owner@example.test').owner_otp_hash,null)
})

test('provider rejection invalidates the issued OTP without creating an account',async t=>{
  const {db,company,post,adminCookie,codes,password}=await withApi(t,true,false)
  const invite=await post('/api/admin/companies/'+company.id+'/team',
    {email:'unconfirmed@example.test',role:'owner',phone:'+5516999999999'},adminCookie)
  assert.equal(invite.status,201)
  const token=invite.body.invitation.token
  const result=await post('/api/team/invitations/otp/start',{token})
  assert.equal(result.status,503)
  assert.equal(result.body.code,'WHATSAPP_DELIVERY_FAILED')
  assert.equal(codes.length,1)
  assert.equal(db.prepare('SELECT owner_otp_hash FROM company_invitations WHERE email=?')
    .get('unconfirmed@example.test').owner_otp_hash,null)
  const rejected=await post('/api/team/invitations/accept',{token,password,code:codes[0].code})
  assert.equal(rejected.status,403)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users WHERE email=?').get('unconfirmed@example.test').n,0)
})

test('five invalid owner OTPs exhaust the challenge and never consume the invite',async t=>{
  const {db,company,post,adminCookie,codes,password}=await withApi(t)
  const invite=await post('/api/admin/companies/'+company.id+'/team',
    {email:'limited@example.test',role:'owner',phone:'+5516999999999'},adminCookie)
  assert.equal(invite.status,201)
  const token=invite.body.invitation.token
  assert.equal((await post('/api/team/invitations/otp/start',{token})).status,200)
  const wrong=codes[0].code==='000000'?'111111':'000000'
  for(let attempt=0;attempt<5;attempt++) {
    assert.equal((await post('/api/team/invitations/accept',{token,password,code:wrong})).status,403)
    assert.equal(db.prepare('SELECT owner_otp_attempts FROM company_invitations WHERE email=?')
      .get('limited@example.test').owner_otp_attempts,attempt+1)
  }
  assert.equal((await post('/api/team/invitations/accept',{token,password,code:codes[0].code})).status,403)
  assert.equal(db.prepare('SELECT owner_otp_attempts FROM company_invitations WHERE email=?')
    .get('limited@example.test').owner_otp_attempts,5)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users WHERE email=?').get('limited@example.test').n,0)
  assert.equal(db.prepare('SELECT consumed_at FROM company_invitations WHERE email=?')
    .get('limited@example.test').consumed_at,null)
})
