import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash, randomUUID} from 'node:crypto'
import {openDatabase} from '../server/db.mjs'
import {createCompany} from '../server/admin.mjs'
import {createInvitation, acceptInvitation, teamActor, changeMember} from '../server/team.mjs'

function fixture(t) {
  const db=openDatabase(':memory:')
  t.after(()=>db.close())
  const now=Date.now(),admin=randomUUID(),owner=randomUUID(),manager=randomUUID(),invitee=randomUUID()
  const insert=db.prepare('INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)')
  insert.run(admin,'admin@qa.example','hash','superadmin',now,now)
  insert.run(owner,'owner@qa.example','hash','user',now,now)
  insert.run(manager,'manager@qa.example','hash','user',now,now)
  insert.run(invitee,'invited@qa.example','hash','user',now,now)
  const company=createCompany(db,{id:admin},{name:'Empresa Isolada QA'}).company
  const member=db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,?,?,?)')
  member.run(company.id,owner,'owner','owner',now)
  member.run(company.id,manager,'member','manager',now)
  const invite=(role='cashier',actorId=manager)=>createInvitation(db,
    teamActor(db,{id:actorId},company.id,actorId===admin),
    {email:'invited@qa.example',role})
  const accept=token=>acceptInvitation(db,token,{id:invitee},null,{})
  const enrolled=()=>db.prepare('SELECT COUNT(*) AS n FROM company_memberships WHERE company_id=? AND user_id=?').get(company.id,invitee).n
  return {db,admin,owner,manager,invitee,company,invite,accept,enrolled}
}

test('SEC-INVITE: removed manager cannot authorize accession using a pending bearer invite',t=>{
  const x=fixture(t),issued=x.invite()
  assert.ok(issued.invitation)
  const owner=teamActor(x.db,{id:x.owner},x.company.id)
  assert.equal(changeMember(x.db,owner,x.manager,null).changed,true)
  assert.equal(x.accept(issued.invitation.token).error,'INVITE_UNAVAILABLE')
  assert.equal(x.enrolled(),0)
})

test('SEC-INVITE: demotion revokes pending bearer invite even after promotion back',t=>{
  const x=fixture(t),issued=x.invite()
  const hash=createHash('sha256').update(issued.invitation.token).digest('hex')
  const owner=teamActor(x.db,{id:x.owner},x.company.id)
  assert.equal(changeMember(x.db,owner,x.manager,'waiter').changed,true)
  assert.ok(x.db.prepare('SELECT revoked_at FROM company_invitations WHERE token_hash=?').get(hash).revoked_at)
  assert.equal(changeMember(x.db,owner,x.manager,'manager').changed,true)
  assert.equal(x.accept(issued.invitation.token).error,'INVITE_UNAVAILABLE')
  assert.equal(x.enrolled(),0)
})

test('SEC-INVITE: disabling issuer blocks pending invite without membership mutation',t=>{
  const x=fixture(t),issued=x.invite('waiter')
  x.db.prepare('UPDATE users SET active=0 WHERE id=?').run(x.manager)
  assert.equal(x.accept(issued.invitation.token).error,'INVITE_UNAVAILABLE')
  assert.equal(x.enrolled(),0)
})

test('SEC-INVITE: authorized issuer continues to enroll correctly',t=>{
  const x=fixture(t),issued=x.invite()
  assert.equal(x.accept(issued.invitation.token).role,'cashier')
  assert.equal(x.enrolled(),1)
})

test('SEC-INVITE: demoted platform inviter cannot issue permanent owner membership',t=>{
  const x=fixture(t)
  const token=x.invite('owner',x.admin).invitation.token
  x.db.prepare("UPDATE users SET platform_role='viewer' WHERE id=?").run(x.admin)
  assert.equal(x.accept(token).error,'INVITE_UNAVAILABLE')
  assert.equal(x.enrolled(),0)
})

test('SEC-INVITE: failed invitation consumption rolls back newly registered account',t=>{
  const x=fixture(t),recipient='rollback-candidate@qa.example'
  const issued=createInvitation(x.db,teamActor(x.db,{id:x.manager},x.company.id),
    {email:recipient,role:'cashier'})
  assert.ok(issued.invitation)
  const hash=createHash('sha256').update(issued.invitation.token).digest('hex')
  // Deterministically reproduce a failed UPDATE after account insertion.
  // Without throwing inside the transaction, the orphan account would commit.
  x.db.exec(`CREATE TRIGGER reject_invite_consumption BEFORE UPDATE OF consumed_at
    ON company_invitations WHEN NEW.token_hash='${hash}'
    BEGIN SELECT RAISE(IGNORE); END`)
  const result=acceptInvitation(x.db,issued.invitation.token,null,'test-hash',{})
  assert.equal(result.error,'INVITE_UNAVAILABLE')
  assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM users WHERE email=?').get(recipient).n,0)
  assert.equal(x.db.prepare('SELECT consumed_at FROM company_invitations WHERE token_hash=?').get(hash).consumed_at,null)
})
