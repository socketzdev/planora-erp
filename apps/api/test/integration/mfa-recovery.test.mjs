import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import pg from 'pg';

const identityUrl=process.env.TEST_IDENTITY_DATABASE_URL;
const migrationUrl=process.env.TEST_MIGRATION_DATABASE_URL;
const runtimeUrl=process.env.TEST_DATABASE_URL;
const aUrl=process.env.TEST_MFA_RECOVERY_A_DATABASE_URL;
const bUrl=process.env.TEST_MFA_RECOVERY_B_DATABASE_URL;
for(const [uri,role] of [
 [identityUrl,'planora_identity'],[migrationUrl,'planora_migration'],
 [runtimeUrl,'planora_runtime'],[aUrl,'planora_recovery_a'],[bUrl,'planora_recovery_b']
]){
 const u=new URL(uri??'');
 if(!['postgres:','postgresql:'].includes(u.protocol)||u.hostname!=='127.0.0.1'
   ||u.pathname!=='/planora_test'||u.username!==role||u.search||u.hash)
  throw Error('Recovery tests require isolated planora_test roles');
}
const digest=text=>createHash('sha256').update(text).digest('hex');
const approve=(db,id,target,evidence,expires)=>db.query(
 'SELECT public.platform_mfa_recovery_approve($1,$2,$3,$4::timestamptz) AS state',
 [id,target,evidence,expires]).then(x=>x.rows[0].state);
const cancel=(db,id,user,evidence,expires)=>db.query('SELECT public.platform_mfa_recovery_cancel($1,$2,$3,$4::timestamptz) AS state',[id,user,evidence,expires]).then(x=>x.rows[0].state);
test('MFA recovery requires two separate custodians, blocks replay, revokes sessions, and invalidates factors',async()=>{
 const identity=new pg.Client({connectionString:identityUrl});
 const admin=new pg.Client({connectionString:migrationUrl});
 const runtime=new pg.Client({connectionString:runtimeUrl});
 const a=new pg.Client({connectionString:aUrl}),b=new pg.Client({connectionString:bUrl});
 await Promise.all([identity.connect(),admin.connect(),runtime.connect(),a.connect(),b.connect()]);
 const user=randomUUID(),oldSession=randomUUID(),caseId=randomUUID(),cancelledCase=randomUUID(),evidence=digest('ticket-verified-human-id');
 const expiry=new Date(Date.now()+10*60_000).toISOString();
 try{
  await identity.query('INSERT INTO public."user"(id,name,email,"emailVerified","twoFactorEnabled") VALUES ($1,$2,$3,true,true)',
   [user,'Recovery Test',user+'@example.test']);
  await admin.query('INSERT INTO public.platform_administrator(user_id) VALUES($1)',[user]);
  await identity.query('INSERT INTO public."twoFactor"(id,secret,"backupCodes","userId",verified) VALUES($1,$2,$3,$4,true)',
   [randomUUID(),'test-secret-not-a-real-otp','[]',user]);
  await identity.query('INSERT INTO public.session(id,token,"userId","expiresAt","updatedAt") VALUES($1,$2,$3,now()+interval \'1 hour\',now())',
   [oldSession,randomUUID(),user]);
  const generation=(await identity.query('SELECT mfa_generation FROM public."user" WHERE id=$1',[user])).rows[0].mfa_generation;
  for(const db of [runtime,identity]){
   const name=(await db.query('SELECT current_user AS name')).rows[0].name;
   const permitted=await db.query(
    "SELECT has_function_privilege(current_user,'public.platform_mfa_recovery_approve(uuid,text,text,timestamptz)','EXECUTE') AS yes");
   assert.equal(permitted.rows[0].yes,false,name+' must not approve');
   await assert.rejects(approve(db,caseId,user,evidence,expiry),error=>error.code==='42501');
  }
  for(const db of [a,b]){
   for(const name of ['user','session','twoFactor','platform_mfa_recovery_request','platform_mfa_recovery_event']){
    const val=await db.query('SELECT has_table_privilege(current_user,$1,$2) AS yes',
       ['public."'+name+'"','SELECT,INSERT,UPDATE,DELETE']);
    assert.equal(val.rows[0].yes,false,'recovery role must not query '+name);
   }
   assert.equal((await db.query('SELECT current_user=SESSION_USER AS same')).rows[0].same,true);
  }
  assert.equal(await approve(a,cancelledCase,user,digest('cancelled'),expiry),'pending_second_approver');
  await assert.rejects(cancel(b,cancelledCase,user,evidence,expiry),e=>e.code==='42501');
  assert.equal(await cancel(b,cancelledCase,user,digest('cancelled'),expiry),'cancelled');
  await assert.rejects(approve(b,cancelledCase,user,digest('cancelled'),expiry),e=>e.code==='42501');
  assert.equal(await approve(a,caseId,user,evidence,expiry),'pending_second_approver');
  assert.equal(await approve(a,caseId,user,evidence,expiry),'pending_second_approver');
  assert.equal((await identity.query('SELECT id FROM public.session WHERE id=$1',[oldSession])).rowCount,1);
  assert.equal((await identity.query('SELECT id FROM public."twoFactor" WHERE "userId"=$1',[user])).rowCount,1);
  await assert.rejects(approve(b,caseId,user,digest('wrong proof'),expiry),e=>e.code==='42501');
  await assert.rejects(approve(b,randomUUID(),user,evidence,new Date(Date.now()-1000).toISOString()),e=>e.code==='42501');
  assert.equal(await approve(b,caseId,user,evidence,expiry),'completed');
  assert.equal(await approve(b,caseId,user,evidence,expiry),'already_completed');
  assert.equal((await identity.query('SELECT id FROM public.session WHERE id=$1',[oldSession])).rowCount,0);
  assert.equal((await identity.query('SELECT id FROM public."twoFactor" WHERE "userId"=$1',[user])).rowCount,0);
  const post=(await identity.query('SELECT "twoFactorEnabled" AS enabled,mfa_generation AS generation FROM public."user" WHERE id=$1',[user])).rows[0];
  assert.equal(post.enabled,false);
  assert.notEqual(post.generation,generation);
  const states=(await admin.query('SELECT id,state,first_approver,second_approver,revoked_sessions FROM public.platform_mfa_recovery_request WHERE id=ANY($1::uuid[])',[[caseId,cancelledCase]])).rows;
  assert.equal(states.find(x=>x.id===caseId).revoked_sessions,1);
  assert.equal(states.find(x=>x.id===caseId).first_approver,'planora_recovery_a');
  assert.equal(states.find(x=>x.id===caseId).second_approver,'planora_recovery_b');
  assert.equal(states.find(x=>x.id===cancelledCase).state,'cancelled');
  const events=(await admin.query('SELECT event FROM public.platform_mfa_recovery_event WHERE request_id=$1 ORDER BY id',[caseId])).rows.map(x=>x.event);
  assert.deepEqual(events,['first_approval','second_approval']);
 }finally{
  await admin.query('DELETE FROM public.platform_mfa_recovery_event WHERE request_id=ANY($1::uuid[])',[[caseId,cancelledCase]]).catch(()=>{});
  await admin.query('DELETE FROM public.platform_mfa_recovery_request WHERE id=ANY($1::uuid[])',[[caseId,cancelledCase]]).catch(()=>{});
  await identity.query('DELETE FROM public."user" WHERE id=$1',[user]).catch(()=>{});
  await Promise.all([identity.end(),admin.end(),runtime.end(),a.end(),b.end()]);
 }
});
