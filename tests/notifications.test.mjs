import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { hashPassword } from '../server/password.mjs'
import {
  notifyCompanyAudit, notificationUnreadCount, notificationPreferences,
  notifySecurityAudit, notifyBillingEvent, notifyPlatformAudit, pruneNotifications,
} from '../server/notifications.mjs'
import { audit } from '../server/store.mjs'
import { grantPlatformAdmin } from '../server/platform-team.mjs'
import { changeSubscription } from '../server/subscriptions.mjs'
import { queueRecoveryNotices } from '../server/billing-recovery.mjs'

async function fixture(t) {
  const db = openDatabase(':memory:')
  const now = Date.now(), password = 'notifications-test-password-123!'
  const hash = await hashPassword(password)
  const ids = { owner: randomUUID(), owner2: randomUUID(), viewer: randomUUID(), outsider: randomUUID() }
  const insert = db.prepare(
    'INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)'
  )
  insert.run(ids.owner,'owner@notifications.test',hash,'superadmin','owner',now,now)
  insert.run(ids.owner2,'owner2@notifications.test',hash,'superadmin','owner',now,now)
  insert.run(ids.viewer,'viewer@notifications.test',hash,'superadmin','viewer',now,now)
  insert.run(ids.outsider,'outsider@notifications.test',hash,'user','viewer',now,now)
  const config = { mode:'test', origin:'http://localhost:5173', encryptionKey:randomBytes(32), trustedProxyIp:'' }
  const server = createApiServer({config,db})
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close()})
  const base='http://127.0.0.1:'+server.address().port

  async function call(path, method='GET', body, cookie, origin=config.origin) {
    const headers={}
    if(cookie)headers.Cookie=cookie
    if(method !== 'GET')headers.Origin=origin
    if(body !== undefined)headers['Content-Type']='application/json'
    const response=await fetch(base+path,{
      method,headers,body:body===undefined?undefined:JSON.stringify(body),
    })
    return {status:response.status,body:await response.json().catch(()=>null),
      cookie:response.headers.get('set-cookie')?.split(';')[0]}
  }
  async function login(email) {
    const result=await call('/api/auth/login','POST',{email,password})
    assert.equal(result.status,200)
    return result.cookie
  }
  const owner=await login('owner@notifications.test')
  const owner2=await login('owner2@notifications.test')
  const viewer=await login('viewer@notifications.test')
  const outsider=await login('outsider@notifications.test')
  return {db,ids,owner,owner2,viewer,outsider,call,config,password}
}

test('platform delivery preserves eligibility, preferences, deduplication and rollback', () => {
  const db = openDatabase(':memory:')
  try {
    const now = Date.now()
    const add = db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,active,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?,?)')
    const users = ['owner', 'muted', 'viewer', 'disabled', 'outsider'].map(() => randomUUID())
    add.run(users[0], 'owner@delivery.test', 'unused', 'superadmin', 'owner', 1, now, now)
    add.run(users[1], 'muted@delivery.test', 'unused', 'superadmin', 'owner', 1, now, now)
    add.run(users[2], 'viewer@delivery.test', 'unused', 'superadmin', 'viewer', 1, now, now)
    add.run(users[3], 'disabled@delivery.test', 'unused', 'superadmin', 'owner', 0, now, now)
    add.run(users[4], 'outsider@delivery.test', 'unused', 'user', 'viewer', 1, now, now)
    db.prepare('INSERT INTO platform_notification_preferences(user_id,companies_enabled,team_enabled,billing_enabled,updated_at) VALUES(?,0,1,0,?)').run(users[1], now)
    const companyEvent = randomUUID(), teamEvent = randomUUID(), billingEvent = randomUUID()
    notifyCompanyAudit(db, companyEvent, 'admin.company_created', randomUUID(), now)
    notifyCompanyAudit(db, companyEvent, 'admin.company_created', randomUUID(), now)
    notifyPlatformAudit(db, teamEvent, 'platform.admin_granted', now)
    notifyBillingEvent(db, billingEvent, 'subscription.trial_started', now)
    const recipients = category => db.prepare('SELECT recipient_id FROM platform_notifications WHERE category=? ORDER BY recipient_id').all(category).map(row => row.recipient_id)
    assert.deepEqual(recipients('companies'), [users[0], users[2]].sort())
    assert.deepEqual(recipients('team'), [users[0], users[1], users[2]].sort())
    assert.deepEqual(recipients('billing'), [users[0]])
    db.exec('BEGIN')
    notifyCompanyAudit(db, randomUUID(), 'admin.company_created', randomUUID(), now)
    db.exec('ROLLBACK')
    assert.deepEqual(recipients('companies'), [users[0], users[2]].sort())
  } finally { db.close() }
})

test('schema v16, cascade delete and baseline preferences are additive',()=>{
  const db=openDatabase(':memory:')
  const versions=db.prepare('SELECT version FROM schema_migrations ORDER BY version').all()
  assert.ok(versions.some(row=>row.version===16))
  const columns=db.prepare('PRAGMA table_info(platform_notifications)').all().map(row=>row.name)
  for(const column of ['recipient_id','event_key','read_at','archived_at','category'])assert.ok(columns.includes(column))
  assert.equal(notificationPreferences(db,'not-an-existing-user').security,true)
  const now=Date.now(),userId=randomUUID()
  db.prepare("INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)")
    .run(userId,'cascade@example.test','unused','superadmin',now,now)
  notifySecurityAudit(db,randomUUID(),'auth.password_changed',userId)
  assert.equal(notificationUnreadCount(db,userId).unread,1)
  db.prepare('DELETE FROM users WHERE id=?').run(userId)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM platform_notifications').get().n,0)
  db.close()
})


test('reopening a v15-like database adds v16 without losing user accounts',()=>{
  const dir=mkdtempSync(join(tmpdir(),'planora-notifications-'))
  const file=join(dir,'planora.sqlite')
  let db
  try{
    db=openDatabase(file)
    const id=randomUUID(),now=Date.now()
    db.prepare("INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)")
      .run(id,'legacy@example.test','unused','superadmin',now,now)
    // Simulate the latest persisted database before the v16 migration.
    db.exec('DROP TABLE platform_notifications; DROP TABLE platform_notification_preferences;')
    db.prepare('DELETE FROM schema_migrations WHERE version=16').run()
    db.close()
    db=openDatabase(file)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users WHERE id=?').get(id).n,1)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM schema_migrations WHERE version=16').get().n,1)
    notifySecurityAudit(db,randomUUID(),'auth.password_changed',id)
    db.close()
    db=openDatabase(file)
    assert.equal(notificationUnreadCount(db,id).unread,1)
  }finally{
    try{db?.close()}catch{}
    rmSync(dir,{recursive:true,force:true})
  }
})

test('session, Superadmin role, origin and strict pagination protect personal inbox',async t=>{
  const f=await fixture(t),base='/api/admin/notifications'
  assert.equal((await f.call(base)).status,401)
  assert.equal((await f.call(base,'GET',undefined,f.outsider)).status,403)
  assert.equal((await f.call(base+'?page=0','GET',undefined,f.owner)).status,400)
  assert.equal((await f.call(base+'?filter=unknown','GET',undefined,f.owner)).status,400)
  assert.equal((await f.call(base+'?category=payments','GET',undefined,f.owner)).status,400)
  assert.equal((await f.call(base+'?surprise=1','GET',undefined,f.owner)).status,400)
  assert.equal((await f.call(base+'/preferences','PATCH',
    {companies:false,team:true,billing:true},f.owner,'https://evil.example')).status,403)
  assert.equal((await f.call(base+'/bulk','POST',{action:'read_all'},f.owner,'https://evil.example')).status,403)
  assert.equal((await f.call(base+'/preferences','PATCH',
    {companies:false,team:true,billing:true,security:false},f.owner)).status,400)
  assert.equal((await f.call(base+'/bulk','POST',{action:'delete_everything'},f.owner)).status,400)
})

test('event is delivered only once per recipient, read/archive/restore are isolated',async t=>{
  const f=await fixture(t),base='/api/admin/notifications',eventId=randomUUID(),companyId=randomUUID()
  notifyCompanyAudit(f.db,eventId,'admin.company_created',companyId)
  notifyCompanyAudit(f.db,eventId,'admin.company_created',companyId)
  const one=await f.call(base,'GET',undefined,f.owner)
  const two=await f.call(base,'GET',undefined,f.owner2)
  const viewer=await f.call(base,'GET',undefined,f.viewer)
  assert.equal(one.body.notifications.length,1)
  assert.equal(two.body.notifications.length,1)
  assert.equal(viewer.body.notifications.length,1)
  assert.equal(one.body.unread,1)
  const id=one.body.notifications[0].id
  const foreign=await f.call(base+'/'+id,'PATCH',{action:'read'},f.viewer)
  assert.equal(foreign.status,200)
  assert.equal(foreign.body.updated,false)
  assert.equal((await f.call(base+'/count','GET',undefined,f.owner)).body.unread,1)
  const read=await f.call(base+'/'+id,'PATCH',{action:'read'},f.owner)
  assert.equal(read.body.updated,true)
  assert.equal(read.body.unread,0)
  assert.equal((await f.call(base+'?filter=unread','GET',undefined,f.owner)).body.total,0)
  const archived=await f.call(base+'/'+id,'PATCH',{action:'archive'},f.owner)
  assert.equal(archived.body.updated,true)
  const archivedList=await f.call(base+'?filter=archived','GET',undefined,f.owner)
  assert.equal(archivedList.body.total,1)
  assert.equal((await f.call(base,'GET',undefined,f.owner)).body.total,0)
  assert.equal((await f.call(base+'/'+id,'PATCH',{action:'restore'},f.owner)).body.updated,true)
  assert.equal((await f.call(base,'GET',undefined,f.owner)).body.total,1)
  assert.equal((await f.call(base+'/'+randomUUID(),'PATCH',{action:'archive'},f.owner)).body.updated,false)
})

test('viewers can manage only own inbox; preferences mute categories except security',async t=>{
  const f=await fixture(t),base='/api/admin/notifications'
  const pref=await f.call(base+'/preferences','GET',undefined,f.viewer)
  assert.deepEqual(pref.body.preferences,{companies:true,team:true,billing:true,security:true})
  const updated=await f.call(base+'/preferences','PATCH',
    {companies:false,team:false,billing:false},f.viewer)
  assert.equal(updated.status,200)
  assert.deepEqual(updated.body.preferences,{companies:false,team:false,billing:false,security:true})
  notifyCompanyAudit(f.db,randomUUID(),'admin.company_status_changed',randomUUID())
  assert.equal((await f.call(base,'GET',undefined,f.viewer)).body.total,0)
  assert.equal((await f.call(base,'GET',undefined,f.owner)).body.total,1)
  audit(f.db,'auth.password_changed',f.ids.viewer)
  const own=await f.call(base,'GET',undefined,f.viewer)
  assert.equal(own.body.total,1)
  assert.equal(own.body.notifications[0].category,'security')
  const bulk=await f.call(base+'/bulk','POST',{action:'read_all'},f.viewer)
  assert.equal(bulk.body.unread,0)
  assert.equal(bulk.body.updated,1)
  assert.equal((await f.call(base+'/bulk','POST',{action:'archive_read'},f.viewer)).body.updated,1)
  assert.equal((await f.call(base+'?filter=archived','GET',undefined,f.viewer)).body.total,1)
})

test('real team and billing events have correct recipients without injecting secrets',async t=>{
  const f=await fixture(t),base='/api/admin/notifications'
  const granted=grantPlatformAdmin(f.db,f.ids.owner,'outsider@notifications.test','viewer')
  assert.deepEqual(granted,{changed:true})
  const after=await f.call(base+'?category=team','GET',undefined,f.owner)
  assert.ok(after.body.total>=1)
  assert.equal(JSON.stringify(after.body).includes(f.password),false)
  const companyId=randomUUID(),now=Date.now()
  f.db.prepare('INSERT INTO companies(id,name,slug,created_at,created_by) VALUES(?,?,?,?,?)')
    .run(companyId,'Notification Test Company','notification-test-company',now,f.ids.owner)
  const trial=changeSubscription(f.db,{id:f.ids.owner},
    {companyId,planCode:'core',action:'trial',idempotencyKey:randomUUID()},null,now)
  assert.ok(trial.subscription)
  assert.equal((await f.call(base+'?category=billing','GET',undefined,f.owner)).body.total,1)
  assert.equal((await f.call(base+'?category=billing','GET',undefined,f.viewer)).body.total,0)
  assert.equal(queueRecoveryNotices(f.db,now+12*86400000),1)
  assert.equal(queueRecoveryNotices(f.db,now+12*86400000),0)
  assert.equal((await f.call(base+'?category=billing','GET',undefined,f.owner)).body.total,2)
  assert.equal((await f.call(base+'?category=billing','GET',undefined,f.viewer)).body.total,0)
})

test('pagination and retention cap old records without removing new alerts',async t=>{
  const f=await fixture(t),base='/api/admin/notifications'
  for(let i=0;i<27;i++)notifySecurityAudit(f.db,randomUUID(),'auth.password_changed',f.ids.owner,Date.now()+i)
  const first=await f.call(base+'?limit=10&page=1','GET',undefined,f.owner)
  assert.equal(first.body.total,27)
  assert.equal(first.body.notifications.length,10)
  assert.equal(first.body.pages,3)
  assert.equal((await f.call(base+'?limit=10&page=3','GET',undefined,f.owner)).body.notifications.length,7)
  assert.equal((await f.call(base+'?limit=10&page=9000','GET',undefined,f.owner)).body.page,3)
  // Old rows are deleted, while recent notifications remain.
  const old=Date.now()-200*86400000
  const id=first.body.notifications[0].id
  f.db.prepare('UPDATE platform_notifications SET created_at=? WHERE id=?').run(old,id)
  assert.equal(pruneNotifications(f.db,Date.now()),1)
  assert.equal(notificationUnreadCount(f.db,f.ids.owner).unread,26)
})

