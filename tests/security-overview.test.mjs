import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { hashPassword } from '../server/password.mjs'
import { createSession } from '../server/store.mjs'

test('security overview exposes only the authenticated account sessions and audit history, with no tokens',async t=>{
  const db=openDatabase(':memory:')
  const config={mode:'test',origin:'http://localhost:5173',encryptionKey:randomBytes(32),trustedProxyIp:''}
  const now=Date.now(),password='security-overview-password-123!'
  const passwordHash=await hashPassword(password)
  const alice=randomUUID(),bob=randomUUID()
  const insert=db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)')
  insert.run(alice,'alice@planora.test',passwordHash,'superadmin','owner',now,now)
  insert.run(bob,'bob@planora.test',passwordHash,'superadmin','admin',now,now)
  const other=createSession(db,bob)
  const server=createApiServer({config,db})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close()})
  const url='http://127.0.0.1:'+server.address().port
  const request=async(path,cookie,body)=>{
    const response=await fetch(url+path,{method:body?'POST':'GET',
      headers:{...(cookie?{Cookie:cookie}:{}),...(body?{Origin:config.origin,'Content-Type':'application/json'}:{})},
      body:body?JSON.stringify(body):undefined})
    return {status:response.status,data:await response.json().catch(()=>null),cookie:response.headers.get('set-cookie')?.split(';')[0]}
  }
  assert.equal((await request('/api/auth/security/overview')).status,401)
  const login=await request('/api/auth/login',null,{email:'alice@planora.test',password})
  assert.equal(login.status,200)
  const current=login.cookie
  const second=createSession(db,alice)
  const expired=createSession(db,alice,now-8*24*60*60*1000)
  db.prepare('INSERT INTO auth_audit(id,user_id,event,created_at) VALUES(?,?,?,?)')
    .run(randomUUID(),alice,'auth.password_changed',now+1)
  db.prepare('INSERT INTO auth_audit(id,user_id,event,created_at) VALUES(?,?,?,?)')
    .run(randomUUID(),bob,'auth.mfa_disabled',now+2)
  const result=await request('/api/auth/security/overview',current)
  assert.equal(result.status,200)
  assert.equal(result.data.email,'alice@planora.test')
  assert.equal(result.data.sessions.length,2)
  assert.equal(result.data.sessions.filter(s=>s.current).length,1)
  assert.ok(result.data.sessions.every(s=>Number.isFinite(s.lastSeenAt)&&Number.isFinite(s.createdAt)))
  assert.ok(result.data.activity.some(e=>e.event==='auth.password_changed'))
  assert.equal(result.data.activity.some(e=>e.event==='auth.mfa_disabled'),false)
  assert.equal(JSON.stringify(result.data).includes(other),false)
  assert.equal(JSON.stringify(result.data).includes(second),false)
  assert.equal(JSON.stringify(result.data).includes(expired),false)
  assert.equal(JSON.stringify(result.data).includes('token_hash'),false)
  assert.equal(result.data.remainingRecoveryCodes,0)
  assert.equal(result.data.mfaEnabled,false)
  assert.equal(result.data.whatsapp.enabled,false)
  assert.equal(result.data.whatsapp.phone,null)
  assert.equal(result.data.sessions.some(s=>s.current),true)
  // The current browser must remain visible even after 20+ other sessions
  // have newer lastSeenAt values (the API intentionally truncates to 20).
  for(let i=0;i<25;i++) createSession(db,alice,now+10_000+i)
  const crowded=await request('/api/auth/security/overview',current)
  assert.equal(crowded.status,200)
  assert.equal(crowded.data.sessionCount,27)
  assert.equal(crowded.data.sessions.length,20)
  assert.equal(crowded.data.sessions.filter(s=>s.current).length,1,
    'The current browser must never disappear from the session inventory')
  assert.equal((await request('/api/auth/security/overview','bad-session')).status,401)
})

test('logout-all requires current password and origin and revokes every session',async t=>{
  const db=openDatabase(':memory:'),password='secure-logout-passphrase-1234'
  const config={mode:'test',origin:'http://localhost:5173',encryptionKey:randomBytes(32),trustedProxyIp:''}
  const now=Date.now(),userId=randomUUID()
  db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)')
    .run(userId,'owner@logout.test',await hashPassword(password),'superadmin','owner',now,now)
  const server=createApiServer({config,db})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close()})
  const url='http://127.0.0.1:'+server.address().port
  const login=await fetch(url+'/api/auth/login',{method:'POST',headers:{Origin:config.origin,'Content-Type':'application/json'},body:JSON.stringify({email:'owner@logout.test',password})})
  const cookie=login.headers.get('set-cookie')?.split(';')[0]
  assert.equal(login.status,200)
  createSession(db,userId)
  const bad=await fetch(url+'/api/auth/logout-all',{method:'POST',headers:{Origin:config.origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify({password:'wrong'})})
  assert.equal(bad.status,401)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id=?').get(userId).n,2)
  const cross=await fetch(url+'/api/auth/logout-all',{method:'POST',headers:{Origin:'https://evil.test','Content-Type':'application/json',Cookie:cookie},body:JSON.stringify({password})})
  assert.equal(cross.status,403)
  const good=await fetch(url+'/api/auth/logout-all',{method:'POST',headers:{Origin:config.origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify({password})})
  assert.equal(good.status,204)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id=?').get(userId).n,0)
  const after=await fetch(url+'/api/auth/security/overview',{headers:{Cookie:cookie}})
  assert.equal(after.status,401)
})
