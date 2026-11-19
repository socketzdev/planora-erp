import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import { createApiServer } from '../server/app.mjs'
import { createSession } from '../server/store.mjs'
import { hashPassword } from '../server/password.mjs'
import { generateTotpCode, createTotpSecret, encryptSecret, recoveryCodeHash } from '../server/mfa.mjs'
import { createPlatformInvitation, previewPlatformInvitation, startPlatformInviteOtp } from '../server/platform-invitations.mjs'
import { grantPlatformAdmin, revokePlatformAdmin, setPlatformAdminRole, listPlatformAdmins } from '../server/platform-team.mjs'
import { pruneOldData } from '../server/store.mjs'
import { startWhatsappOtp } from '../server/whatsapp.mjs'

function fixture(t) {
  const db=openDatabase(':memory:')
  t.after(()=>db.close())
  const now=Date.now(),owner1=randomUUID(),owner2=randomUUID(),recipient=randomUUID()
  const insert=db.prepare(
    'INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at,active) VALUES(?,?,?,?,?,?,?,1)'
  )
  insert.run(owner1,'owner1@planora.test','hash','superadmin','owner',now,now)
  insert.run(owner2,'owner2@planora.test','hash','superadmin','owner',now,now)
  insert.run(recipient,'recipient@planora.test','hash','user','viewer',now,now)
  const config={mode:'test',encryptionKey:randomBytes(32),whatsapp:{enabled:true}}
  const issue=(by=owner2,body={email:'recipient@planora.test',role:'admin'})=>{
    const result=createPlatformInvitation(db,by,body,config)
    assert.ok(result.invitation,JSON.stringify(result))
    return result.invitation.token
  }
  return {db,owner1,owner2,recipient,config,issue}
}

test('security: demoting and restoring an owner never revives invitations from before demotion',t=>{
  const f=fixture(t),token=f.issue()
  assert.ok(previewPlatformInvitation(f.db,token,f.config).invitation)
  assert.equal(setPlatformAdminRole(f.db,f.owner1,f.owner2,'admin').changed,true)
  assert.equal(previewPlatformInvitation(f.db,token,f.config).error,'INVITE_UNAVAILABLE')
  assert.equal(setPlatformAdminRole(f.db,f.owner1,f.owner2,'owner').changed,true)
  assert.equal(previewPlatformInvitation(f.db,token,f.config).error,'INVITE_UNAVAILABLE',
    'A previously invalidated invite must stay invalid after owner status is restored')
})

test('security: revoking and later regranting a platform owner never resurrects their old invites',t=>{
  const f=fixture(t),token=f.issue()
  assert.equal(revokePlatformAdmin(f.db,f.owner1,f.owner2).changed,true)
  assert.equal(previewPlatformInvitation(f.db,token,f.config).error,'INVITE_UNAVAILABLE')
  assert.equal(grantPlatformAdmin(f.db,f.owner1,'owner2@planora.test','owner').changed,true)
  assert.equal(previewPlatformInvitation(f.db,token,f.config).error,'INVITE_UNAVAILABLE',
    'Revoked owner tokens must remain permanently invalidated even after role regrant')
})

test('audit: target identity survives 30-day invitation metadata retention cleanup',t=>{
  const f=fixture(t),token=f.issue()
  f.db.prepare('UPDATE platform_admin_invitations SET expires_at=? WHERE token_hash=?')
    .run(Date.now()-31*24*60*60*1000,
      createHash('sha256').update(token).digest('hex'))
  pruneOldData(f.db)
  const activity=listPlatformAdmins(f.db).activity
  const event=activity.find(item=>item.event==='platform.invitation_created')
  assert.ok(event)
  assert.equal(event.targetEmail,'recipient@planora.test',
    'Auditors must retain event attribution even after transient invitation metadata is purged')
})


test('security: 60-minute invite-phone quota is not erased by 15-minute WhatsApp maintenance',async t=>{
  const f=fixture(t),phone='+5516999999999'
  const token=f.issue(f.owner1,{email:'fresh@planora.test',role:'admin',phone})
  const key=createHmac('sha256',f.config.encryptionKey)
    .update('platform-invite-phone:'+phone).digest('hex')
  // A quota window started 16 minutes ago, with seven sends already recorded.
  // Invoking the other WhatsApp workflow must not drop the ongoing 1-hour bucket.
  f.db.prepare('INSERT INTO whatsapp_limits(bucket_hash,count,window_start) VALUES(?,?,?)')
    .run(key,7,Date.now()-16*60*1000)
  const req={socket:{remoteAddress:'127.0.0.1'},headers:{}}
  assert.deepEqual(await startWhatsappOtp(f.db,f.config,req,{phone:'+5516888888888',purpose:'login'}),{ok:true})
  const attempt=startPlatformInviteOtp(f.db,f.config,token)
  assert.equal(attempt.error,'TRY_LATER','Cross-service cleanup must preserve active 1-hour OTP quotas')
})


test('security: a pending owner invite cannot survive direct promotion then access revocation',t=>{
  const f=fixture(t),token=f.issue(f.owner1,{email:'recipient@planora.test',role:'owner'})
  assert.equal(grantPlatformAdmin(f.db,f.owner1,'recipient@planora.test','viewer').changed,true)
  assert.equal(previewPlatformInvitation(f.db,token,f.config).error,'INVITE_UNAVAILABLE')
  assert.equal(revokePlatformAdmin(f.db,f.owner1,f.recipient).changed,true)
  assert.equal(previewPlatformInvitation(f.db,token,f.config).error,'INVITE_UNAVAILABLE',
    'Owner invite must not be resurrected when the recipient becomes a regular user again')
})

async function issueAuthenticatedOwnerAction(f,path,body) {
  const currentPassword='audit-incident-response-password-123!'
  f.db.prepare('UPDATE users SET password_hash=? WHERE id=?')
    .run(await hashPassword(currentPassword),f.owner2)
  const config={...f.config,origin:'http://localhost:5173',trustedProxyIp:''}
  const server=createApiServer({config,db:f.db})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  try{
    const session=createSession(f.db,f.owner2)
    const response=await fetch('http://127.0.0.1:'+server.address().port+path,{
      method:'POST',
      headers:{Origin:config.origin,'Content-Type':'application/json',Cookie:'planora_session='+session},
      body:JSON.stringify({password:currentPassword,...body}),
    })
    return {status:response.status,body:await response.text()}
  }finally{await new Promise(resolve=>server.close(resolve))}
}

test('incident response: signing out all owner sessions permanently cancels outstanding invitations',async t=>{
  const f=fixture(t),token=f.issue()
  const result=await issueAuthenticatedOwnerAction(f,'/api/auth/logout-all',{})
  assert.equal(result.status,204,result.body)
  assert.equal(previewPlatformInvitation(f.db,token,f.config).error,'INVITE_UNAVAILABLE',
    'Logout-all should stop unredeemed admin invitations as part of incident response')
})

test('incident response: resetting an owner password cancels outstanding invites',async t=>{
  const f=fixture(t),token=f.issue()
  const result=await issueAuthenticatedOwnerAction(f,'/api/auth/change-password',
    {newPassword:'a-brand-new-incident-password-123!'})
  assert.equal(result.status,204,result.body)
  assert.equal(previewPlatformInvitation(f.db,token,f.config).error,'INVITE_UNAVAILABLE',
    'A password rotation must not leave maliciously issued owner invites redeemable')
})

test('incident response: owner MFA activation cancels invites issued under their previous security posture',async t=>{
  const f=fixture(t),token=f.issue()
  const started=await issueAuthenticatedOwnerAction(f,'/api/auth/mfa/start',{})
  assert.equal(started.status,200,started.body)
  const secret=JSON.parse(started.body).secret
  const code=generateTotpCode(secret,Math.floor(Date.now()/30000))
  const confirmed=await issueAuthenticatedOwnerAction(f,'/api/auth/mfa/confirm',{code})
  assert.equal(confirmed.status,200,confirmed.body)
  assert.equal(previewPlatformInvitation(f.db,token,f.config).error,'INVITE_UNAVAILABLE',
    'Enabling owner MFA must invalidate bearer links issued before the security change')
})

function enrollOwnerForRecoveryTest(f){
  const secret=createTotpSecret()
  const recoveryCode='ABCDEF-012345-123456-789ABC'
  f.db.prepare('UPDATE users SET mfa_secret_cipher=? WHERE id=?')
    .run(encryptSecret(secret,f.config.encryptionKey),f.owner2)
  f.db.prepare('INSERT INTO recovery_codes(user_id,code_hash) VALUES(?,?)')
    .run(f.owner2,recoveryCodeHash(recoveryCode,f.config.encryptionKey))
  return recoveryCode
}

test('incident response: removing owner MFA cancels their pending admin invitations',async t=>{
  const f=fixture(t),token=f.issue(),code=enrollOwnerForRecoveryTest(f)
  const result=await issueAuthenticatedOwnerAction(f,'/api/auth/mfa/disable',{code})
  assert.equal(result.status,200,result.body)
  assert.equal(previewPlatformInvitation(f.db,token,f.config).error,'INVITE_UNAVAILABLE',
    'Outstanding admin bearer links must be invalidated when MFA is removed')
})

test('incident response: owner recovery-code rotation cancels their pending admin invitations',async t=>{
  const f=fixture(t),token=f.issue(),code=enrollOwnerForRecoveryTest(f)
  const result=await issueAuthenticatedOwnerAction(f,'/api/auth/mfa/recovery/rotate',{code})
  assert.equal(result.status,200,result.body)
  assert.equal(previewPlatformInvitation(f.db,token,f.config).error,'INVITE_UNAVAILABLE',
    'Outstanding admin bearer links must be invalidated when recovery credentials rotate')
})
