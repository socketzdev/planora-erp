import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import { createPlatformInvitation } from '../server/platform-invitations.mjs'
import { grantPlatformAdmin, listPlatformAdmins } from '../server/platform-team.mjs'

function setup(t){
  const db=openDatabase(':memory:')
  t.after(()=>db.close())
  const now=Date.now(),owner=randomUUID(),recipient=randomUUID()
  const insert=db.prepare("INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)")
  insert.run(owner,'owner@audit.test','hash','superadmin','owner',now,now)
  insert.run(recipient,'recipient@audit.test','hash','user','viewer',now,now)
  // UUIDs are random: an earlier event with a lexicographically larger ID
  // MUST NOT be listed as newer just because a second event shared the millisecond.
  const priorId='ffffffff-ffff-ffff-ffff-ffffffffffff'
  db.prepare("INSERT INTO admin_audit(id,actor_id,entity_type,entity_id,event,details_json,created_at) VALUES(?,?, 'platform_user',?,?,?,?)")
    .run(priorId,owner,owner,'platform.previous_action','{}',now)
  return {db,owner,now,recipient,config:{mode:'test',encryptionKey:randomBytes(32),whatsapp:{enabled:true}}}
}

test('audit ordering: newly created invitation follows earlier event in same millisecond',t=>{
  const f=setup(t),old=Date.now
  Date.now=()=>f.now
  try {
    const result=createPlatformInvitation(f.db,f.owner,
      {email:'brandnew@audit.test',role:'admin',phone:'+5516999999999'},f.config)
    assert.ok(result.invitation)
  } finally { Date.now=old }
  const events=listPlatformAdmins(f.db).activity
  assert.equal(events[0].event,'platform.invitation_created')
  assert.equal(events[1].event,'platform.previous_action')
  assert.ok(events[0].createdAt>events[1].createdAt,
    'Event timestamp must be monotonic even if wall clock did not advance')
})

test('audit ordering: direct role grant must appear after an earlier audit event in same millisecond',t=>{
  const f=setup(t),old=Date.now
  Date.now=()=>f.now
  try { assert.equal(grantPlatformAdmin(f.db,f.owner,'recipient@audit.test','viewer').changed,true) }
  finally { Date.now=old }
  const events=listPlatformAdmins(f.db).activity
  assert.equal(events[0].event,'platform.admin_granted')
  assert.ok(events[0].createdAt>events[1].createdAt)
})
