import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import {
  createPlatformInvitation, startPlatformInviteOtp, acceptPlatformInvitation,
  previewPlatformInvitation,
} from '../server/platform-invitations.mjs'

function fixture(t){
  const db=openDatabase(':memory:')
  t.after(()=>db.close())
  const now=Date.now(),ownerId=randomUUID()
  db.prepare("INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) " +
    "VALUES(?,?,?,'superadmin','owner',?,?)")
    .run(ownerId,'owner@audit.example','encoded-password',now,now)
  const config={mode:'test',encryptionKey:randomBytes(32),whatsapp:{enabled:true}}
  const email='boundary-case@audit.example',phone='+5516999999999'
  const {invitation}=createPlatformInvitation(db,ownerId,{email,role:'owner',phone},config)
  assert.ok(invitation)
  const issued=startPlatformInviteOtp(db,config,invitation.token)
  assert.ok(issued.code)
  const hash=createHash('sha256').update(invitation.token).digest('hex')
  return {db,email,token:invitation.token,code:issued.code,config,hash}
}

test('atomicity: a platform invite expiring between SMS proof and consuming token must not create a privileged account', t=>{
  const f=fixture(t)
  const now=Date.now()
  f.db.prepare('UPDATE platform_admin_invitations SET expires_at=? WHERE token_hash=?')
    .run(now+50,f.hash)
  const original=Date.now
  let reads=0
  // Controlled clock crossing the invitation expiry *during* one transaction.
  // First read: invite validity; second read: OTP validity; third: user insertion;
  // fourth: token consumption. Reproduces the clock-boundary race deterministically.
  Date.now=()=>{
    reads++
    return reads>=4 ? now+100 : now
  }
  let outcome
  try{
    outcome=acceptPlatformInvitation(f.db,f.token,null,'encoded-password',f.config,f.code)
  }finally{Date.now=original}
  assert.equal(outcome.error,'INVITE_UNAVAILABLE')
  assert.ok(reads>=4,'The clock crossed the relevant validity boundary')
  const users=f.db.prepare('SELECT id,role,platform_role FROM users WHERE email=?').all(f.email)
  assert.deepEqual(users,[],
    'A rejected invite may not commit an orphan Superadmin user even when it expired mid-transaction')
  const row=f.db.prepare('SELECT consumed_at FROM platform_admin_invitations WHERE token_hash=?').get(f.hash)
  assert.equal(row.consumed_at,null)
  const after=Date.now
  Date.now=()=>now+100
  try {
    assert.equal(previewPlatformInvitation(f.db,f.token,f.config).error,'INVITE_UNAVAILABLE')
  } finally { Date.now=after }
})


test('property: invite acceptance never commits a privileged account when reporting any rejection at six clock boundaries', t=>{
  for(const boundary of [1,2,3,4,5,6]){
    const f=fixture(t)
    const now=Date.now()
    f.db.prepare('UPDATE platform_admin_invitations SET expires_at=? WHERE token_hash=?')
      .run(now+40,f.hash)
    const original=Date.now
    let reads=0,outcome
    Date.now=()=>{
      reads++
      return reads>=boundary ? now+90 : now
    }
    try{
      outcome=acceptPlatformInvitation(f.db,f.token,null,'encoded-password',f.config,f.code)
    }finally{Date.now=original}
    assert.ok(reads>=1, 'Must test a real clock transition at boundary '+boundary)
    const user=f.db.prepare('SELECT role,platform_role FROM users WHERE email=?').get(f.email)
    const invitation=f.db.prepare('SELECT consumed_at FROM platform_admin_invitations WHERE token_hash=?').get(f.hash)
    if(outcome.error){
      assert.equal(user,undefined,'No Superadmin row on a reported failure (boundary '+boundary+')')
      assert.equal(invitation.consumed_at,null,'Token must be unconsumed on rejection')
    }else{
      assert.equal(outcome.role,'owner')
      assert.equal(user.role,'superadmin')
      assert.ok(invitation.consumed_at!==null)
    }
  }
})
