import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { readConfig } from '../server/config.mjs'
import { hashPassword } from '../server/password.mjs'
import { createTotpSecret, encryptSecret, generateTotpCode } from '../server/mfa.mjs'

async function waitUntil(predicate, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() >= deadline) throw new Error('Timed out waiting for queued WhatsApp delivery')
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

async function fixture(t, enabled = true) {
  const delivered = []
  const config = { mode: 'test', origin: 'http://localhost:5173',
    encryptionKey: randomBytes(32), trustedProxyIp: '',
    whatsapp: enabled ? { enabled: true, sender: async (phone, code) => delivered.push({ phone, code }) } :
      { enabled: false },
  }
  const db = openDatabase(':memory:')
  const id = randomUUID()
  const password = 'long-test-password-123!'
  const email = 'whatsapp-owner@example.test'
  const now = Date.now()
  db.prepare('INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?, ?,?,?)')
    .run(id,email,await hashPassword(password),'superadmin',now,now)
  const server = createApiServer({ config, db })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close() })
  const url = 'http://127.0.0.1:' + server.address().port
  async function post(path, data, cookie = null, origin = config.origin) {
    const headers = { 'content-type': 'application/json', origin }
    if (cookie) headers.cookie = cookie
    const res = await fetch(url + '/api/auth/' + path,
      { method: 'POST', headers, body: JSON.stringify(data) })
    return { status: res.status, body: await res.json().catch(() => null),
      cookie: res.headers.get('set-cookie')?.split(';')[0],
      rawCookie: res.headers.get('set-cookie') }
  }
  async function get(path, cookie) {
    const res = await fetch(url + '/api/auth/' + path, { headers: cookie ? { cookie } : {} })
    return { status: res.status, body: await res.json() }
  }
  const login = async () => post('login', { email, password })
  return { config,db,id,password,email,delivered,login,post,get,waitForDelivery: n => waitUntil(() => delivered.length >= n) }
}

test('WhatsApp integration stays disabled without Meta credentials; no false verification', async t => {
  const f = await fixture(t, false)
  assert.deepEqual((await f.get('whatsapp/availability')).body, { enabled: false })
  const response = await f.post('whatsapp/login/start',{phone:'+5516999999999'})
  assert.equal(response.status,503)
  assert.equal(f.delivered.length,0)
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM whatsapp_challenges').get().n,0)
})

test('OTP is cryptographic, bounded, one-use: link and passwordless login both work', async t => {
  const f = await fixture(t)
  const phone = '+5516999999999'
  const signin = await f.login()
  assert.equal(signin.status,200)
  const start = await f.post('whatsapp/link/start',{phone,password:f.password},signin.cookie)
  assert.equal(start.status,202)
  await f.waitForDelivery(1)
  assert.equal(f.delivered.length,1)
  await f.waitForDelivery(1)
  const otp = f.delivered[0].code
  assert.match(otp,/^[0-9]{6}$/)
  assert.equal(f.db.prepare('SELECT code_hash FROM whatsapp_challenges').get().code_hash.includes(otp),false)
  const withoutCookie = await f.post('whatsapp/link/verify',{phone,code:otp})
  assert.equal(withoutCookie.status,401)
  const wrong = await f.post('whatsapp/link/verify',{phone,code:otp==='000000'?'999999':'000000'},signin.cookie)
  assert.equal(wrong.status,400)
  assert.equal(f.db.prepare('SELECT whatsapp_phone FROM users WHERE id=?').get(f.id).whatsapp_phone,null)
  const linked = await f.post('whatsapp/link/verify',{phone,code:otp},signin.cookie)
  assert.equal(linked.status,200)
  assert.equal(linked.body.phone,phone)
  assert.equal(f.db.prepare('SELECT whatsapp_phone FROM users WHERE id=?').get(f.id).whatsapp_phone,phone)
  assert.equal((await f.post('whatsapp/link/verify',{phone,code:otp},linked.cookie)).status,400)
  const anon = await f.post('whatsapp/login/start',{phone:'+5516888888888'})
  assert.equal(anon.status,202)
  assert.equal(anon.body.message,(await f.post('whatsapp/login/start',{phone})).body.message)
  await f.waitForDelivery(2)
  assert.equal(f.delivered.length,2)
  const loginOtp = f.delivered[1].code
  assert.equal((await f.post('whatsapp/login/verify',{phone,code:'000000'})).status,401)
  const signedIn = await f.post('whatsapp/login/verify',{phone,code:loginOtp})
  assert.equal(signedIn.status,200)
  assert.equal(signedIn.body.user.id,f.id)
  assert.ok(signedIn.cookie)
  assert.equal((await f.post('whatsapp/login/verify',{phone,code:loginOtp})).status,401)
  assert.equal((await f.get('me',signedIn.cookie)).status,200)
})

test('WhatsApp login respects TOTP on MFA accounts and rejects stolen/replayed OTP', async t => {
  const f = await fixture(t)
  const phone='+5516999999999'
  f.db.prepare('UPDATE users SET whatsapp_phone=? WHERE id=?').run(phone,f.id)
  const secret=createTotpSecret()
  f.db.prepare('UPDATE users SET mfa_secret_cipher=? WHERE id=?').run(encryptSecret(secret,f.config.encryptionKey),f.id)
  assert.equal((await f.post('whatsapp/login/start',{phone})).status,202)
  await f.waitForDelivery(1)
  const otp=f.delivered[0].code
  const needMfa=await f.post('whatsapp/login/verify',{phone,code:otp})
  assert.equal(needMfa.status,401)
  assert.equal(needMfa.body.code,'MFA_REQUIRED')
  const badMfa=await f.post('whatsapp/login/verify',{phone,code:otp,mfaCode:'BAD'})
  assert.equal(badMfa.status,401)
  const correct=generateTotpCode(secret,Math.floor(Date.now()/30000))
  const success=await f.post('whatsapp/login/verify',{phone,code:otp,mfaCode:correct})
  assert.equal(success.status,200)
  assert.equal((await f.post('whatsapp/login/verify',{phone,code:otp,mfaCode:correct})).status,401)
})

test('login cannot use unknown or deactivated accounts and does not expose existence', async t => {
  const f=await fixture(t)
  const phone='+5516999999999'
  const unknown=await f.post('whatsapp/login/start',{phone})
  assert.equal(unknown.status,202)
  assert.equal(f.delivered.length,0)
  f.db.prepare('UPDATE users SET whatsapp_phone=?, active=0 WHERE id=?').run(phone,f.id)
  const disabled=await f.post('whatsapp/login/start',{phone})
  assert.equal(disabled.status,202)
  assert.equal(f.delivered.length,0)
  const verify=await f.post('whatsapp/login/verify',{phone,code:'123456'})
  assert.equal(verify.status,401)
})

test('linking requires a password, exact origin, authenticated session and real OTP', async t => {
  const f=await fixture(t)
  const phone='+5516999999999'
  const signin=await f.login()
  const invalidOrigin=await f.post('whatsapp/link/start',{phone,password:f.password},signin.cookie,'https://evil.example')
  assert.equal(invalidOrigin.status,403)
  assert.equal((await f.post('whatsapp/link/start',{phone,password:f.password})).status,401)
  assert.equal((await f.post('whatsapp/link/start',{phone,password:'wrong'} ,signin.cookie)).status,401)
  assert.equal(f.delivered.length,0)
  const ok=await f.post('whatsapp/link/start',{phone,password:f.password},signin.cookie)
  assert.equal(ok.status,202)
})

test('send rate limits apply to unknown numbers before costing provider credits', async t => {
  const f=await fixture(t)
  const phone='+5516888888888'
  for(let i=0;i<5;i++) assert.equal((await f.post('whatsapp/login/start',{phone})).status,202)
  const blocked=await f.post('whatsapp/login/start',{phone})
  assert.equal(blocked.status,429)
  assert.equal(f.delivered.length,0)
})

test('unlink revokes old WhatsApp challenges and login capability without revoking new web session', async t => {
  const f=await fixture(t)
  const phone='+5516999999999'
  const signin=await f.login()
  assert.equal((await f.post('whatsapp/link/start',{phone,password:f.password},signin.cookie)).status,202)
  const linked=await f.post('whatsapp/link/verify',{phone,code:(await f.waitForDelivery(1),f.delivered[0].code)},signin.cookie)
  assert.equal(linked.status,200)
  await f.post('whatsapp/login/start',{phone})
  await f.waitForDelivery(2)
  assert.equal(f.delivered.length,2)
  const removed=await f.post('whatsapp/unlink',{password:f.password},linked.cookie)
  assert.equal(removed.status,200)
  assert.equal(removed.body.phone,null)
  assert.equal(f.db.prepare('SELECT whatsapp_phone FROM users WHERE id=?').get(f.id).whatsapp_phone,null)
  assert.equal((await f.post('whatsapp/login/verify',{phone,code:f.delivered[1].code})).status,401)
  assert.equal((await f.get('me',removed.cookie)).status,200)
})

test('production-style env rejects partial credentials and enables only complete Meta config', () => {
  const base={
    NODE_ENV:'production',APP_ORIGIN:'https://example.test',AUTH_HOST:'127.0.0.1',
    AUTH_TRUSTED_PROXY_IP:'127.0.0.1',MFA_ENCRYPTION_KEY:randomBytes(32).toString('hex'),
  }
  assert.equal(readConfig(base).whatsapp.enabled,false)
  assert.throws(()=>readConfig({...base,WHATSAPP_ACCESS_TOKEN:'partial'}))
  const config=readConfig({...base,WHATSAPP_ACCESS_TOKEN:'a'.repeat(30),
    WHATSAPP_PHONE_NUMBER_ID:'1234567890',WHATSAPP_AUTH_TEMPLATE:'planora_login',
    WHATSAPP_TEMPLATE_LANGUAGE:'pt_BR',WHATSAPP_API_VERSION:'v27.0'})
  assert.equal(config.whatsapp.enabled,true)
  assert.equal(config.whatsapp.version,'v27.0')
})


test('WhatsApp link OTP is bound to the password-confirming session, not just the account', async t => {
  const f = await fixture(t)
  const phone = '+5516999999999'
  const first = await f.login()
  const second = await f.login()
  assert.equal(first.status, 200)
  assert.equal(second.status, 200)
  assert.notEqual(first.cookie, second.cookie)
  assert.equal((await f.post('whatsapp/link/start', {phone,password:f.password}, first.cookie)).status, 202)
  await f.waitForDelivery(1)
  const otp = f.delivered[0].code
  // A different, valid session on the SAME account did not pass the
  // password/MFA confirmation which authorized this specific phone link.
  const wrongSession = await f.post('whatsapp/link/verify', {phone,code:otp}, second.cookie)
  assert.equal(wrongSession.status, 400)
  assert.equal(f.db.prepare('SELECT whatsapp_phone FROM users WHERE id=?').get(f.id).whatsapp_phone, null)
  // The original authenticated and recently verified session can still finish.
  const original = await f.post('whatsapp/link/verify', {phone,code:otp}, first.cookie)
  assert.equal(original.status, 200)
  assert.equal(original.body.phone, phone)
})

test('Phone link OTP cannot survive logout and a fresh login', async t => {
  const f = await fixture(t)
  const phone = '+5516999999999'
  const first = await f.login()
  assert.equal((await f.post('whatsapp/link/start', {phone,password:f.password}, first.cookie)).status, 202)
  await f.waitForDelivery(1)
  const code = f.delivered[0].code
  assert.equal((await f.post('logout', {}, first.cookie)).status, 204)
  const second = await f.login()
  const attempted = await f.post('whatsapp/link/verify', {phone,code}, second.cookie)
  assert.equal(attempted.status, 400)
  assert.equal(f.db.prepare('SELECT whatsapp_phone FROM users WHERE id=?').get(f.id).whatsapp_phone, null)
})

test('OTP requests return independent of provider latency and do not expose enrolled number', async t => {
  const f = await fixture(t)
  const enrolled = '+5516999999999', unknown = '+5516888888888'
  f.db.prepare('UPDATE users SET whatsapp_phone=? WHERE id=?').run(enrolled, f.id)
  f.config.whatsapp.sender = async (phone, code) => {
    await new Promise(resolve => setTimeout(resolve, 250))
    f.delivered.push({phone,code})
  }
  const begun = performance.now()
  const known = await f.post('whatsapp/login/start',{phone:enrolled})
  const elapsed = performance.now() - begun
  const other = await f.post('whatsapp/login/start',{phone:unknown})
  assert.equal(known.status, 202)
  assert.equal(other.status, 202)
  assert.equal(known.body.message, other.body.message)
  assert.ok(elapsed < 200, 'HTTP login must not wait for slow provider: ' + elapsed)
  await f.waitForDelivery(1)
})

test('simultaneous OTP requests do not invalidate an earlier provider delivery', async t => {
  const f = await fixture(t)
  const phone='+5516999999999'
  f.db.prepare('UPDATE users SET whatsapp_phone=? WHERE id=?').run(phone,f.id)
  const [one,two] = await Promise.all([
    f.post('whatsapp/login/start',{phone}), f.post('whatsapp/login/start',{phone}),
  ])
  assert.equal(one.status,202)
  assert.equal(two.status,202)
  await f.waitForDelivery(1)
  assert.equal(f.delivered.length,1,'Repeated requests share the same outstanding challenge')
  const verified=await f.post('whatsapp/login/verify',{phone,code:f.delivered[0].code})
  assert.equal(verified.status,200)
})

test('queued codes are encrypted at rest and removed from the queue after delivery', async t => {
  const f=await fixture(t)
  const phone='+5516999999999'
  const signin=await f.login()
  assert.equal((await f.post('whatsapp/link/start',{phone,password:f.password},signin.cookie)).status,202)
  const queued = f.db.prepare('SELECT ciphertext,status FROM whatsapp_outbox').get()
  assert.ok(queued)
  assert.ok(!queued.ciphertext?.includes('000000'))
  await f.waitForDelivery(1)
  await waitUntil(() => f.db.prepare('SELECT status FROM whatsapp_outbox').get()?.status === 'sent')
  assert.equal(f.db.prepare('SELECT ciphertext FROM whatsapp_outbox').get().ciphertext,null)
})

test('provider transient failures retry the SAME OTP without replacing the challenge', async t => {
  const f=await fixture(t)
  const phone='+5516999999999'
  f.db.prepare('UPDATE users SET whatsapp_phone=? WHERE id=?').run(phone,f.id)
  let tries=0
  f.config.whatsapp.sender=async (recipient,code) => {
    tries++
    if (tries === 1) throw new Error('temporary Meta outage')
    f.delivered.push({phone:recipient,code})
  }
  assert.equal((await f.post('whatsapp/login/start',{phone})).status,202)
  const id=f.db.prepare("SELECT id FROM whatsapp_challenges WHERE purpose='login'").get().id
  await f.waitForDelivery(1)
  assert.equal(tries,2)
  assert.equal(f.db.prepare("SELECT id FROM whatsapp_challenges WHERE purpose='login'").get().id,id)
  assert.equal((await f.post('whatsapp/login/verify',{phone,code:f.delivered[0].code})).status,200)
})

test('a queued WhatsApp OTP survives database reopening and can be delivered by another process', async t => {
  const {mkdtempSync,rmSync} = await import('node:fs')
  const {tmpdir} = await import('node:os')
  const {join} = await import('node:path')
  const {startWhatsappOtp,dispatchWhatsappOutbox} = await import('../server/whatsapp.mjs')
  const dir=mkdtempSync(join(tmpdir(),'planora-outbox-'))
  let db
  try {
    db=openDatabase(join(dir,'auth.sqlite'))
    const id=randomUUID(),now=Date.now(),phone='+5516999999999'
    db.prepare("INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at,whatsapp_phone) VALUES(?,?,?,'user',?,?,?)")
      .run(id,'outbox@example.test','unused',now,now,phone)
    const delivered=[]
    const config={mode:'test',origin:'http://localhost:5173',encryptionKey:randomBytes(32),trustedProxyIp:'',
      whatsapp:{enabled:true,sender:async (dest,code)=>delivered.push({dest,code})}}
    const fakeReq={socket:{remoteAddress:'127.0.0.1'},headers:{}}
    const sent=await startWhatsappOtp(db,config,fakeReq,{phone,purpose:'login'})
    assert.equal(sent.ok,true)
    assert.equal(db.prepare('SELECT status FROM whatsapp_outbox').get().status,'pending')
    db.close(); db=openDatabase(join(dir,'auth.sqlite'))
    assert.equal(await dispatchWhatsappOutbox(db,config),1)
    assert.equal(delivered.length,1)
    assert.equal(db.prepare('SELECT ciphertext FROM whatsapp_outbox').get().ciphertext,null)
  } finally { db?.close();rmSync(dir,{recursive:true,force:true}) }
})

test('independent sessions receive their own phone-link authorization challenge', async t => {
  const f = await fixture(t)
  const phone = '+5516999999999'
  const first = await f.login()
  const second = await f.login()
  assert.equal(first.status, 200)
  assert.equal(second.status, 200)
  assert.notEqual(first.cookie, second.cookie)

  assert.equal((await f.post('whatsapp/link/start', {phone,password:f.password}, first.cookie)).status, 202)
  await f.waitForDelivery(1)
  const firstCode = f.delivered[0].code
  const firstChallenge = f.db.prepare("SELECT id,link_session_hash FROM whatsapp_challenges WHERE purpose='link'").get()
  assert.match(firstChallenge.link_session_hash, /^[a-f0-9]{64}$/)

  // A second legitimate login that performs its own password check must not
  // receive the first session's unusable OTP. It gets an independent challenge.
  assert.equal((await f.post('whatsapp/link/start', {phone,password:f.password}, second.cookie)).status, 202)
  await f.waitForDelivery(2)
  const secondCode = f.delivered[1].code
  const secondChallenge = f.db.prepare("SELECT id,link_session_hash FROM whatsapp_challenges WHERE purpose='link'").get()
  assert.notEqual(firstChallenge.id, secondChallenge.id)
  assert.notEqual(firstChallenge.link_session_hash, secondChallenge.link_session_hash)
  assert.equal((await f.post('whatsapp/link/verify',{phone,code:firstCode},first.cookie)).status,400)
  const linked = await f.post('whatsapp/link/verify',{phone,code:secondCode},second.cookie)
  assert.equal(linked.status,200)
  assert.equal(linked.body.phone,phone)
})

test('same-session repeat phone-link requests reuse one outstanding OTP', async t => {
  const f=await fixture(t)
  const phone='+5516999999999'
  const signin=await f.login()
  assert.equal((await f.post('whatsapp/link/start',{phone,password:f.password},signin.cookie)).status,202)
  assert.equal((await f.post('whatsapp/link/start',{phone,password:f.password},signin.cookie)).status,202)
  await f.waitForDelivery(1)
  assert.equal(f.delivered.length,1)
  assert.equal((await f.post('whatsapp/link/verify',{phone,code:f.delivered[0].code},signin.cookie)).status,200)
})
