import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import pg from 'pg';
import {bindActiveRuntimeSession} from './runtime-session-fixture.mjs';

const urls=[process.env.TEST_DATABASE_URL,process.env.TEST_MIGRATION_DATABASE_URL,process.env.TEST_IDENTITY_DATABASE_URL];
for(const [index,username] of ['planora_runtime','planora_migration','planora_identity'].entries()){
 const url=new URL(urls[index]);
 if(!['postgres:','postgresql:'].includes(url.protocol)||url.pathname!=='/planora_test'
    ||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username!==username
    ||url.search||url.hash)throw Error('Teste exige o PostgreSQL local isolado planora_test.');
}
test('onboarding, menu público e dispositivo são isolados, opt-in e revogáveis',async()=>{
 const owner=new pg.Client({connectionString:urls[1]});
 const runtime=new pg.Pool({connectionString:urls[0],max:2});
 const identity=new pg.Pool({connectionString:urls[2],max:1});
 const user=randomUUID(),tenant=randomUUID(),company=randomUUID(),branch=randomUUID(),otherBranch=randomUUID(),jobId=randomUUID();
 const token=randomBytes(32).toString('hex'),revoked=randomBytes(32).toString('hex');
 await owner.connect();
 try{
  await identity.query('INSERT INTO public."user"(id,name,email,"emailVerified") VALUES($1,$2,$3,true)',
   [user,'Food manager',user+'@example.test']);
  await identity.query('INSERT INTO public.session(id,"userId",token,"expiresAt","updatedAt") VALUES($1,$2,$3,now()+interval \'1 hour\',now())',
   [randomUUID(),user,randomUUID()]);
  await owner.query('INSERT INTO public.tenant(id,name) VALUES($1,$2)',[tenant,'Tenant Food']);
  await owner.query('INSERT INTO public.company(tenant_id,id,name) VALUES($1,$2,$3)',[tenant,company,'Pizzaria Exemplo']);
  await owner.query('INSERT INTO public.tenant_membership(tenant_id,user_id) VALUES($1,$2)',[tenant,user]);
  await owner.query('INSERT INTO public.membership_company_scope(tenant_id,user_id,company_id) VALUES($1,$2,$3)',[tenant,user,company]);
  await owner.query('INSERT INTO public.branch(tenant_id,company_id,id,name) VALUES($1,$2,$3,$4),($1,$2,$5,$6)',
   [tenant,company,branch,'Teste',otherBranch,'Unidade sem acesso']);
  await owner.query('INSERT INTO public.membership_branch_scope(tenant_id,user_id,company_id,branch_id) VALUES($1,$2,$3,$4)',[tenant,user,company,branch]);
  await owner.query("INSERT INTO public.company_profile(tenant_id,company_id,email,country,timezone,currency,locale,ecosystem_id,segment_name) VALUES($1,$2,'food@example.test','BR','America/Sao_Paulo','BRL','pt-BR','food','Pizzarias')",[tenant,company]);
  await owner.query("INSERT INTO public.food_table_permission(tenant_id,company_id,branch_id,user_id,permission) VALUES($1,$2,$3,$4,'manage')",[tenant,company,branch,user]);
  await owner.query("INSERT INTO public.food_product_permission(tenant_id,company_id,branch_id,user_id,permission) VALUES($1,$2,$3,$4,'manage')",[tenant,company,branch,user]);
  // Qualquer acesso público sem token de QR válido não revela cardápio nem filial.
  assert.equal((await runtime.query('SELECT public.food_public_menu_read($1) AS result',[randomUUID()])).rows[0].result,null);
  const client=await runtime.connect();
  let publicId;
  try{
   await client.query('BEGIN');
   await bindActiveRuntimeSession(identity,client,user,tenant);
   const get=(await client.query("SELECT public.food_public_menu_admin($1,$2,$3,'get') AS result",[tenant,company,branch])).rows[0].result;
   assert.equal(get.enabled,false);
   const forbiddenMenu=(await client.query("SELECT public.food_public_menu_admin($1,$2,$3,'enable') AS result",[tenant,company,otherBranch])).rows[0].result;
   assert.equal(forbiddenMenu.error,'forbidden','não publica QR de filial sem permissão');
   const forbiddenTables=(await client.query('SELECT public.food_onboarding_seed_tables($1,$2,$3) AS result',[tenant,company,otherBranch])).rows[0].result;
   assert.equal(forbiddenTables.error,'forbidden','não cria mesas noutra filial');
   const forbiddenDevice=(await client.query("SELECT public.food_print_device_admin($1,$2,$3,'enroll',$4,$5) AS result",
     [tenant,company,otherBranch,revoked,'Impressora forjada'])).rows[0].result;
   assert.equal(forbiddenDevice.error,'forbidden','não ativa dispositivo noutra filial');
   const seed=(await client.query('SELECT public.food_onboarding_seed_tables($1,$2,$3) AS result',[tenant,company,branch])).rows[0].result;
   assert.deepEqual([seed.created,seed.tableCount],[6,6]);
   const replay=(await client.query('SELECT public.food_onboarding_seed_tables($1,$2,$3) AS result',[tenant,company,branch])).rows[0].result;
   assert.equal(replay.created,0);assert.equal(replay.alreadyConfigured,true);
   const enabled=(await client.query("SELECT public.food_public_menu_admin($1,$2,$3,'enable') AS result",[tenant,company,branch])).rows[0].result;
   assert.equal(enabled.enabled,true);publicId=enabled.publicId;
   const enroll=(await client.query("SELECT public.food_print_device_admin($1,$2,$3,'enroll',$4,$5) AS result",
     [tenant,company,branch,token,'Cozinha'])).rows[0].result;
   assert.equal(enroll.enabled,true);assert.ok(enroll.terminalId);
   assert.equal(JSON.stringify(enroll).includes(token),false);
   await client.query('COMMIT');
  }finally{await client.query('ROLLBACK');client.release();}
  const first=(await runtime.query('SELECT public.food_public_menu_read($1) AS result',[publicId])).rows[0].result;
  assert.equal(first.branchName,'Teste');assert.equal(first.orderingEnabled,false);assert.deepEqual(first.products,[]);
  await owner.query('INSERT INTO public.food_product(tenant_id,company_id,branch_id,name,description,category,price_cents,created_by,request_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
   [tenant,company,branch,'Pizza Calabresa','8 fatias','Pizzas',6990,user,randomUUID()]);
  const publicCatalog=(await runtime.query('SELECT public.food_public_menu_read($1) AS result',[publicId])).rows[0].result;
  assert.deepEqual(publicCatalog.products,[{name:'Pizza Calabresa',description:'8 fatias',category:'Pizzas',priceCents:6990}]);
  assert.equal(JSON.stringify(publicCatalog).includes(user),false,'não expõe identidade do operador');
  assert.equal(JSON.stringify(publicCatalog).includes('tenantId'),false,'não expõe tenant interno');
  const hashed=(await owner.query('SELECT encode(token_hash,\'hex\') AS value FROM public.food_print_device WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3',
   [tenant,company,branch])).rows[0].value;
  assert.equal(hashed.length,64);assert.notEqual(hashed,token,'token não é armazenado em texto claro');
  assert.equal((await runtime.query('SELECT public.food_print_device_next($1) AS result',[revoked])).rows[0].result.error,'unauthorized');
  assert.equal((await runtime.query('SELECT public.food_print_device_next($1) AS result',[token])).rows[0].result.job,null);
  const tableId=(await owner.query('SELECT id FROM public.food_table WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 LIMIT 1',[tenant,company,branch])).rows[0].id;
  const sessionId=randomUUID(),itemId=randomUUID();
  await owner.query('INSERT INTO public.food_table_session(tenant_id,company_id,branch_id,id,table_id,opened_by,request_key) VALUES($1,$2,$3,$4,$5,$6,$7)',
   [tenant,company,branch,sessionId,tableId,user,randomUUID()]);
  await owner.query('INSERT INTO public.food_print_job(tenant_id,company_id,branch_id,id,session_id,table_id,payload,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
   [tenant,company,branch,jobId,sessionId,tableId,JSON.stringify({sessionId,tableId,tableName:'Mesa 01',tableArea:'Salão',openedBy:user,items:[{id:itemId,name:'Pizza',quantity:1,notes:''}]}),user]);
  const next=(await runtime.query('SELECT public.food_print_device_next($1) AS result',[token])).rows[0].result;
  assert.equal(next.job.id,jobId);
  const claimId=randomUUID();
  const claimed=(await runtime.query('SELECT public.food_print_device_claim($1,$2,$3) AS result',[token,jobId,claimId])).rows[0].result;
  assert.equal(claimed.state,'claimed');
  assert.equal((await runtime.query('SELECT public.food_print_device_claim($1,$2,$3) AS result',[token,jobId,randomUUID()])).rows[0].result.error,'already_dispatched');
  const mismatched=(await runtime.query("SELECT public.food_print_device_report($1,$2,$3,'sent_to_socket') AS result",
   [token,jobId,randomUUID()])).rows[0].result;
  assert.equal(mismatched.error,'attempt_conflict','não confirma tentativa de outro dispositivo');
  const reported=(await runtime.query("SELECT public.food_print_device_report($1,$2,$3,'sent_to_socket') AS result",
   [token,jobId,claimId])).rows[0].result;
  assert.equal(reported.state,'sent_to_socket');
  assert.equal((await runtime.query('SELECT public.food_print_device_next($1) AS result',[token])).rows[0].result.job,null);
  const client2=await runtime.connect();
  try{
   await client2.query('BEGIN');await bindActiveRuntimeSession(identity,client2,user,tenant);
   const rotated=(await client2.query("SELECT public.food_public_menu_admin($1,$2,$3,'rotate') AS result",[tenant,company,branch])).rows[0].result;
   assert.notEqual(rotated.publicId,publicId);
   assert.equal((await client2.query('SELECT public.food_public_menu_read($1) AS result',[publicId])).rows[0].result,null,
    'rotação revoga link antigo mesmo com cardápio ainda ativo');
   assert.equal((await client2.query('SELECT public.food_public_menu_read($1) AS result',[rotated.publicId])).rows[0].result.branchName,'Teste');
   const disabled=(await client2.query("SELECT public.food_public_menu_admin($1,$2,$3,'disable') AS result",[tenant,company,branch])).rows[0].result;
   assert.equal(disabled.enabled,false);
   const shut=(await client2.query("SELECT public.food_print_device_admin($1,$2,$3,'disable') AS result",[tenant,company,branch])).rows[0].result;
   assert.equal(shut.enabled,false);
   await client2.query('COMMIT');
  }finally{await client2.query('ROLLBACK');client2.release();}
  assert.equal((await runtime.query('SELECT public.food_public_menu_read($1) AS result',[publicId])).rows[0].result,null);
  assert.equal((await runtime.query('SELECT public.food_print_device_next($1) AS result',[token])).rows[0].result.error,'unauthorized');
  const count=await owner.query('SELECT count(*)::int AS count FROM public.food_table WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3',[tenant,company,branch]);
  assert.equal(count.rows[0].count,6);
 }finally{
  await owner.query('DELETE FROM public.tenant WHERE id=$1',[tenant]).catch(()=>{});
  await identity.query('DELETE FROM public."user" WHERE id=$1',[user]).catch(()=>{});
  await runtime.end();await owner.end();await identity.end();
 }
});
