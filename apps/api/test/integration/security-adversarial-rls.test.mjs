// Authorization boundary tests against a real, disposable PostgreSQL instance.
// This is NOT a penetration test of a deployed environment.
// Fail closed: never allow these tests to connect to anything but local planora_test.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';

const targets=[
  ['TEST_DATABASE_URL','planora_runtime'],
  ['TEST_IDENTITY_DATABASE_URL','planora_identity'],
  ['TEST_PLATFORM_CONTROL_DATABASE_URL','planora_control'],
  ['TEST_MIGRATION_DATABASE_URL','planora_migration'],
  ['TEST_MFA_RECOVERY_A_DATABASE_URL','planora_recovery_a'],
  ['TEST_MFA_RECOVERY_B_DATABASE_URL','planora_recovery_b']
];
for(const [key,role] of targets){
  const value=process.env[key];
  if(!value)throw Error('LOCAL_TEST_DATABASE_REQUIRED_'+key);
  const url=new URL(value);
  if(!['postgres:','postgresql:'].includes(url.protocol)||
      !['127.0.0.1','localhost','[::1]'].includes(url.hostname)||
      url.pathname!=='/planora_test'||url.username!==role||!url.password||
      url.search||url.hash)
    throw Error('ISOLATED_LOCAL_TEST_DATABASE_REQUIRED_'+key);
}
const connect=async key=>{
  const client=new pg.Client({connectionString:process.env[key],connectionTimeoutMillis:3000});
  await client.connect();
  return client;
};

test('adversarial SQL: the runtime login cannot gain identity, control or recovery powers',async()=>{
  const runtime=await connect('TEST_DATABASE_URL');
  const identity=await connect('TEST_IDENTITY_DATABASE_URL');
  const control=await connect('TEST_PLATFORM_CONTROL_DATABASE_URL');
  try{
    const role=(await runtime.query(`SELECT rolname,rolsuper,rolbypassrls,rolcreaterole
      FROM pg_roles WHERE rolname=current_user`)).rows[0];
    assert.equal(role.rolname,'planora_runtime');
    assert.equal(role.rolsuper,false);
    assert.equal(role.rolbypassrls,false);
    assert.equal(role.rolcreaterole,false);

    for(const forbidden of ['planora_identity','planora_control','planora_migration','planora_worker','planora_recovery_a','planora_recovery_b']){
      const canAssume=await runtime.query('SELECT pg_has_role(current_user,$1,\'MEMBER\') AS member',[forbidden]);
      assert.equal(canAssume.rows[0].member,false,'runtime inherits '+forbidden);
      await assert.rejects(runtime.query('SET ROLE '+forbidden),error=>error.code==='42501');
    }
    for(const [table,rights] of [
      ['public."user"',['INSERT','UPDATE','DELETE']],
      ['public.account',['SELECT','INSERT','UPDATE','DELETE']],
      ['public.session',['SELECT','INSERT','UPDATE','DELETE']],
      ['public."twoFactor"',['SELECT','INSERT','UPDATE','DELETE']],
      ['public.verification',['SELECT','INSERT','UPDATE','DELETE']],
      ['public."rateLimit"',['SELECT','INSERT','UPDATE','DELETE']]
    ]){
      for(const privilege of rights){
        const result=await runtime.query('SELECT has_table_privilege(current_user,$1,$2) AS allowed',[table,privilege]);
        assert.equal(result.rows[0].allowed,false,table+' exposed '+privilege);
      }
    }
    for(const db of [identity,control]){
      const roleName=(await db.query('SELECT current_user AS role')).rows[0].role;
      for(const table of ['public.food_table_session','public.food_pos_sale','public.tenant']){
        const result=await db.query('SELECT has_table_privilege(current_user,$1,\'SELECT,INSERT,UPDATE,DELETE\') AS allowed',[table]);
        assert.equal(result.rows[0].allowed,false,roleName+' can read/write '+table);
      }
    }
    for(const signature of [
      'public.platform_mfa_recovery_approve(uuid,text,text,timestamptz)',
      'public.platform_mfa_recovery_cancel(uuid,text,text,timestamptz)'
    ]){
      for(const db of [runtime,identity,control]){
        const result=await db.query('SELECT has_function_privilege(current_user,$1,\'EXECUTE\') AS allowed',[signature]);
        assert.equal(result.rows[0].allowed,false,'non-custodian can execute '+signature);
      }
    }
  }finally{
    await Promise.all([runtime.end(),identity.end(),control.end()]);
  }
});

test('adversarial SQL: forged GUCs cannot open SELECT policies or Food security-definer entrypoints',async()=>{
  const runtime=await connect('TEST_DATABASE_URL');
  const user=randomUUID(),session=randomUUID();
  const tenant=randomUUID(),company=randomUUID(),branch=randomUUID();
  try{
    await runtime.query('BEGIN');
    await runtime.query(`SELECT set_config('planora.user_id',$1,true),
      set_config('planora.tenant_id',$2,true),set_config('planora.session_id',$3,true)`,[user,tenant,session]);
    assert.equal((await runtime.query('SELECT public.planora_runtime_session_valid() AS valid')).rows[0].valid,false);

    const rls=await runtime.query(`SELECT c.relname, c.relforcerowsecurity,
      EXISTS(SELECT 1 FROM pg_policy p
        WHERE p.polrelid=c.oid AND p.polname='runtime_session_gate'
        AND NOT p.polpermissive
        AND (SELECT oid FROM pg_roles WHERE rolname='planora_runtime')=ANY(p.polroles)
      ) AS gated
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relrowsecurity
        AND (c.relname=ANY($1::text[]) OR left(c.relname,5)='food_' OR c.relname='company_profile')`,
      [['tenant','tenant_membership','company','branch','membership_company_scope','membership_branch_scope']]);
    assert.ok(rls.rows.length>=10,'expected multi-tenant and Food RLS relations');
    for(const row of rls.rows){
      assert.equal(row.gated,true,'missing restrictive active-session gate: '+row.relname);
      // Individual tables can legitimately differ in FORCE RLS configuration;
      // the runtime must not own any of these objects.
    }
    for(const table of ['tenant','company','branch','tenant_membership','membership_company_scope','membership_branch_scope']){
      const result=await runtime.query('SELECT count(*)::int AS count FROM public."'+table+'"');
      assert.equal(result.rows[0].count,0,'forged session exposed '+table);
    }
    for(const [name,argCount] of [
      ['food_company_enabled',2],['food_lock_table_manage',3],
      ['food_lock_product_manage',3],['food_session_lock',3],
      ['food_lock_service_manage',3]
    ]){
      const args=[tenant,company,branch].slice(0,argCount);
      let denied=false;
      try{
        const sql='SELECT public.'+name+'('+args.map((_,i)=>'$'+(i+1)+'::uuid').join(',')+') AS allowed';
        const result=await runtime.query(sql,args);
        denied=result.rows[0].allowed===false;
      }catch(error){
        // A revoked EXECUTE grant also denies access. A different database
        // error is a regression that must be investigated, not silently accepted.
        if(error.code!=='42501')throw error;
        denied=true;
      }
      assert.equal(denied,true,'forged context passed '+name);
    }
    await runtime.query('ROLLBACK');
    assert.equal((await runtime.query('SELECT public.planora_runtime_session_valid() AS valid')).rows[0].valid,false);
  }finally{
    await runtime.query('ROLLBACK').catch(()=>{});
    await runtime.end();
  }
});

test('adversarial catalog: sensitive SECURITY DEFINER functions retain a pinned search_path and narrow EXECUTE',async()=>{
  const db=await connect('TEST_MIGRATION_DATABASE_URL');
  try{
    const functions=await db.query(`SELECT p.proname,p.oid::regprocedure::text AS signature,
      p.proconfig,owner.rolname AS owner
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      JOIN pg_roles owner ON owner.oid=p.proowner
      WHERE n.nspname='public' AND p.prosecdef`);
    assert.ok(functions.rows.length>5,'expected a set of privileged functions');
    for(const fn of functions.rows){
      assert.ok(Array.isArray(fn.proconfig)&&fn.proconfig.some(s=>/^search_path=pg_catalog(?:$|,)/.test(s)),
        'SECURITY DEFINER lacks trusted catalog-first search_path: '+fn.signature);
      assert.notEqual(fn.owner,'planora_runtime','runtime owns definer '+fn.signature);
      assert.notEqual(fn.owner,'planora_identity','identity owns definer '+fn.signature);
    }
    for(const signature of [
      'public.planora_runtime_session_valid()',
      'public.planora_food_default_branch()',
      'public.platform_mfa_recovery_approve(uuid,text,text,timestamptz)',
      'public.platform_mfa_recovery_cancel(uuid,text,text,timestamptz)'
    ]){
      const result=await db.query(`SELECT EXISTS(SELECT 1 FROM pg_proc p
        CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) acl
        WHERE p.oid=$1::regprocedure AND acl.grantee=0 AND acl.privilege_type='EXECUTE') AS exposed`,[signature]);
      assert.equal(result.rows[0].exposed,false,'PUBLIC EXECUTE leak: '+signature);
    }
  }finally{await db.end();}
});
