import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';

const runtimeUrl=process.env.TEST_DATABASE_URL;
const identityUrl=process.env.TEST_IDENTITY_DATABASE_URL;
for(const [uri,username] of [[runtimeUrl,'planora_runtime'],[identityUrl,'planora_identity']]){
 const u=new URL(uri??'');
 if(!['postgres:','postgresql:'].includes(u.protocol)||u.hostname!=='127.0.0.1'
   ||u.pathname!=='/planora_test'||u.username!==username||u.search||u.hash)
  throw Error('Identity isolation test requires dedicated local planora_test roles');
}
test('database login separation: runtime cannot mutate users, sessions, factors or read credential secrets',async()=>{
 const runtime=new pg.Client({connectionString:runtimeUrl}),identity=new pg.Client({connectionString:identityUrl});
 await Promise.all([runtime.connect(),identity.connect()]);
 const id=randomUUID(),accountId=randomUUID(),sessionId=randomUUID();
 try{
  for(const table of ['user','account','session','verification','rateLimit','twoFactor','planora_invitation','planora_invitation_rate']){
   const relation='public."'+table+'"';
   for(const privilege of ['INSERT','UPDATE','DELETE']){
    const result=await runtime.query('SELECT has_table_privilege(current_user,$1,$2) AS allowed',[relation,privilege]);
    assert.equal(result.rows[0].allowed,false,'runtime must not have '+privilege+' on '+table);
   }
  }
  for(const table of ['account','verification','rateLimit','twoFactor','planora_invitation','planora_invitation_rate']){
   const result=await runtime.query('SELECT has_table_privilege(current_user,$1,$2) AS allowed',['public."'+table+'"','SELECT']);
   assert.equal(result.rows[0].allowed,false,'runtime must not read '+table);
  }
  // Every tenant-facing RLS relation must have the additional restrictive
  // session gate, including Food tables created by earlier migrations.
  const policies=await runtime.query(`SELECT c.relname, p.polpermissive, p.polname
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    LEFT JOIN pg_policy p ON p.polrelid=c.oid
      AND p.polname='runtime_session_gate'
      AND NOT p.polpermissive
      AND (SELECT oid FROM pg_roles WHERE rolname='planora_runtime')=ANY(p.polroles)
    WHERE n.nspname='public' AND c.relrowsecurity
      AND (c.relname=ANY($1::text[]) OR left(c.relname,5)='food_' OR c.relname='company_profile')
    ORDER BY c.relname`,
    [['tenant','tenant_membership','company','branch','membership_company_scope','membership_branch_scope']]);
  assert.ok(policies.rows.length>10,'expected tenant and Food RLS objects');
  for(const row of policies.rows)assert.equal(row.polname,'runtime_session_gate','missing restrictive policy: '+row.relname);
  assert.equal((await runtime.query('SELECT public.planora_runtime_session_valid() AS valid')).rows[0].valid,false);
  assert.equal((await runtime.query("SELECT has_function_privilege(current_user,'public.planora_runtime_session_valid()','EXECUTE') AS allowed")).rows[0].allowed,true);
  assert.equal((await identity.query("SELECT has_function_privilege(current_user,'public.planora_runtime_session_valid()','EXECUTE') AS allowed")).rows[0].allowed,false);
  await assert.rejects(runtime.query('SELECT password FROM public.account'),error=>error.code==='42501');
  await assert.rejects(runtime.query('SELECT secret FROM public."twoFactor"'),error=>error.code==='42501');
  assert.equal((await runtime.query('SELECT public.planora_factor_verified($1) AS verified',[id])).rows[0].verified,null);
  await assert.rejects(runtime.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)',
   [id,'bad',id+'@example.test']),error=>error.code==='42501');
  await identity.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)',
   [id,'Authorized',id+'@example.test']);
  await identity.query('INSERT INTO public.account(id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())',
   [accountId,id,'credential',id,'test-hash']);
  await identity.query('INSERT INTO public.session(id,token,"userId","expiresAt","updatedAt") VALUES ($1,$2,$3,now()+interval \'1 hour\',now())',
   [sessionId,randomUUID(),id]);
  assert.equal((await identity.query('SELECT id FROM public.session WHERE id=$1',[sessionId])).rowCount,1);
  await assert.rejects(runtime.query('SELECT id FROM public.session WHERE id=$1',[sessionId]),error=>error.code==='42501');
  assert.equal((await runtime.query('SELECT public.planora_lock_identity_session($1,$2) AS valid',[id,sessionId])).rows[0].valid,true);
  assert.equal((await runtime.query('SELECT public.planora_lock_identity_session($1,$2) AS valid',[id,randomUUID()])).rows[0].valid,false);
  await assert.rejects(runtime.query('SELECT id FROM public.session WHERE id=$1 FOR SHARE NOWAIT',[sessionId]),error=>error.code==='42501');
  await assert.rejects(runtime.query('UPDATE public.session SET "expiresAt"=now() WHERE id=$1',[sessionId]),
   error=>error.code==='42501');
  await assert.rejects(identity.query('SELECT id FROM public.tenant'),error=>error.code==='42501');
  assert.equal((await runtime.query("SELECT pg_has_role(current_user,'planora_identity','MEMBER') AS member")).rows[0].member,false);
 }finally{
  await identity.query('DELETE FROM public."user" WHERE id=$1',[id]).catch(()=>{});
  await Promise.all([runtime.end(),identity.end()]);
 }
});
