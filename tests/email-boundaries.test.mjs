import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import { normalizeEmail } from '../server/store.mjs'
import { createPlatformInvitation } from '../server/platform-invitations.mjs'

test('input integrity: email validation rejects embedded ASCII controls instead of persisting poisoned recipient identities', t=>{
  const db=openDatabase(':memory:')
  t.after(()=>db.close())
  const now=Date.now(),owner=randomUUID()
  db.prepare("INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,'superadmin','owner',?,?)")
    .run(owner,'owner@audit.test','hash',now,now)
  const config={mode:'test',encryptionKey:randomBytes(32),whatsapp:{enabled:true}}
  for(const control of [0,1,27,31,127,133,159]){
    const email='admin'+String.fromCharCode(control)+'@example.com'
    assert.equal(normalizeEmail(email),null,'Invalid email contains code '+control)
    const created=createPlatformInvitation(db,owner,{email,role:'admin',phone:'+5516999999999'},config)
    assert.equal(created.error,'INVALID_INPUT')
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM platform_admin_invitations').get().n,0)
  assert.equal(normalizeEmail('Normal.User+tag@Example.com'),'normal.user+tag@example.com')
})
