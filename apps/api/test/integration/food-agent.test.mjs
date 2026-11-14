import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {hashPassword} from 'better-auth/crypto';
import {signFoodAgentProposal} from '../../dist/ai/agent-proposal.js';
import {signAgentOperation} from '../../dist/ai/agent-operations.js';
import pg from 'pg';
const u=[process.env.TEST_DATABASE_URL,process.env.TEST_MIGRATION_DATABASE_URL,process.env.TEST_IDENTITY_DATABASE_URL];
for(const [i,role] of ['planora_runtime','planora_migration','planora_identity'].entries()){
 const url=new URL(u[i]??'');
 if(!['postgres:','postgresql:'].includes(url.protocol)||url.pathname!=='/planora_test'
   ||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username!==role
   ||url.search||url.hash)throw Error('AGENT_TEST_REQUIRES_ISOLATED_DATABASE');
}
test('agent executes product once after signed session-bound approval; enforces origin and branch',async()=>{
 const owner=new pg.Client({connectionString:u[1]}),identity=new pg.Pool({connectionString:u[2],max:2});
 const user=randomUUID(),tenant=randomUUID(),company=randomUUID(),branch=randomUUID(),otherBranch=randomUUID();
 const email='agent-'+user+'@example.test',password='Safe-Agent-Password-1029384';
 const secret='test-only-secret-at-least-thirty-two-characters';
 const env={...process.env,PORT:'19912',DATABASE_URL:u[0],IDENTITY_DATABASE_URL:u[2],
   BETTER_AUTH_URL:'http://127.0.0.1:19912',WEB_ORIGIN:'http://127.0.0.1:5173',BETTER_AUTH_SECRET:secret};
 delete env.GEMINI_API_KEY;delete env.SMTP_HOST;delete env.GOOGLE_CLIENT_ID;delete env.GOOGLE_CLIENT_SECRET;
 let child;await owner.connect();
 const endpoint=(b)=>'/api/tenant-contexts/'+tenant+'/companies/'+company+'/branches/'+b+'/food/ai/agent/';
 const call=(path,data,cookie,origin=env.WEB_ORIGIN)=>fetch('http://127.0.0.1:19912'+path,{
   method:data===undefined?'GET':'POST',headers:{origin,...(data===undefined?{}:{'content-type':'application/json'}),...(cookie?{cookie}:{})},
   ...(data===undefined?{}:{body:JSON.stringify(data)})});
 try{
  await identity.query('DELETE FROM public."rateLimit"');
  await identity.query('INSERT INTO public."user"(id,name,email,"emailVerified") VALUES($1,$2,$3,true)',[user,'Agent manager',email]);
  await identity.query('INSERT INTO public.account(id,"accountId","providerId","userId",password,"updatedAt") VALUES($1,$2,$3,$4,$5,now())',[randomUUID(),user,'credential',user,await hashPassword(password)]);
  await owner.query('INSERT INTO public.tenant(id,name) VALUES($1,$2)',[tenant,'Agent tenant']);
  await owner.query('INSERT INTO public.company(tenant_id,id,name) VALUES($1,$2,$3)',[tenant,company,'Agent pizzeria']);
  await owner.query('INSERT INTO public.tenant_membership(tenant_id,user_id) VALUES($1,$2)',[tenant,user]);
  await owner.query('INSERT INTO public.membership_company_scope(tenant_id,user_id,company_id) VALUES($1,$2,$3)',[tenant,user,company]);
  await owner.query('INSERT INTO public.branch(tenant_id,company_id,id,name) VALUES($1,$2,$3,$4),($1,$2,$5,$6)',
   [tenant,company,branch,'Authorized',otherBranch,'Unauthorized']);
  await owner.query('INSERT INTO public.membership_branch_scope(tenant_id,user_id,company_id,branch_id) VALUES($1,$2,$3,$4)',[tenant,user,company,branch]);
  await owner.query("INSERT INTO public.company_profile(tenant_id,company_id,email,country,timezone,currency,locale,ecosystem_id,segment_name) VALUES($1,$2,'agent@example.test','BR','America/Sao_Paulo','BRL','pt-BR','food','Pizzarias')",[tenant,company]);
  await owner.query("INSERT INTO public.food_table_permission(tenant_id,company_id,branch_id,user_id,permission) VALUES($1,$2,$3,$4,'manage')",[tenant,company,branch,user]);
  await owner.query("INSERT INTO public.food_product_permission(tenant_id,company_id,branch_id,user_id,permission) VALUES($1,$2,$3,$4,'manage')",[tenant,company,branch,user]);
  child=spawn(process.execPath,['dist/main.js'],{env,stdio:'ignore'});
  let ready=false;for(let i=0;i<90;i++){if(child.exitCode!==null)throw Error('API_DID_NOT_START');
   try{if((await call('/health')).ok){ready=true;break;}}catch{}await delay(100);}
  assert.equal(ready,true,'HTTP server starts');
  const signIn=await call('/api/auth/sign-in/email',{email,password});
  assert.equal(signIn.status,200,await signIn.clone().text());
  const cookie=signIn.headers.get('set-cookie')?.split(';')[0];assert.ok(cookie);
  const session=(await identity.query('SELECT id FROM public.session WHERE "userId"=$1 ORDER BY "createdAt" DESC LIMIT 1',[user])).rows[0].id;
  const scope={tenantId:tenant,companyId:company,branchId:branch};
  const draft={name:'Pizza Agent Test',category:'Pizzas',description:'',priceCents:4990};
  const {token,proposal}=signFoodAgentProposal(scope,{userId:user,sessionId:session,platform:null},draft,secret);
  assert.equal((await call(endpoint(branch)+'execute',{token},cookie,'https://attacker.example')).status,403);
  assert.equal((await call(endpoint(otherBranch)+'execute',{token},cookie)).status,403,'branch scope cannot be changed');
  assert.equal((await call(endpoint(branch)+'execute',{token:token.slice(0,-1)+'x'},cookie)).status,403);
  assert.equal((await call(endpoint(branch)+'execute',{token})).status,401,'login required');
  const created=await call(endpoint(branch)+'execute',{token},cookie);
  assert.equal(created.status,201,await created.clone().text());
  const data=await created.json();
  assert.equal(data.status,'completed');assert.equal(data.replayed,false);
  assert.equal(data.product.name,draft.name);assert.equal(data.product.priceCents,4990);
  const replay=await call(endpoint(branch)+'execute',{token},cookie);
  assert.equal(replay.status,200);const repeated=await replay.json();
  assert.equal(repeated.replayed,true);assert.equal(repeated.product.id,data.product.id);
  const rows=await owner.query('SELECT name,category,description,price_cents,created_by,request_key FROM public.food_product WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3',[tenant,company,branch]);
  assert.equal(rows.rowCount,1,'only one product despite replay');
  assert.equal(rows.rows[0].request_key,proposal.key);
  assert.equal(rows.rows[0].created_by,user);
  assert.equal((await owner.query('SELECT count(*)::int AS n FROM public.food_product WHERE branch_id=$1',[otherBranch])).rows[0].n,0);
  const actor={userId:user,sessionId:session,platform:null};
  const tableData={name:'Mesa Agent 12',area:'Salão',capacity:4};
  const tableProof=signAgentOperation(scope,actor,'food.table.create',tableData,secret);
  assert.equal((await call(endpoint(otherBranch)+'execute',{token:tableProof.token},cookie)).status,403);
  const tableCreated=await call(endpoint(branch)+'execute',{token:tableProof.token},cookie);
  assert.equal(tableCreated.status,201,await tableCreated.clone().text());
  const table=await tableCreated.json();
  assert.equal(table.action,'food.table.create');assert.equal(table.table.name,tableData.name);
  assert.equal(table.replayed,false);
  const tableAgain=await call(endpoint(branch)+'execute',{token:tableProof.token},cookie);
  assert.equal(tableAgain.status,200);
  assert.equal((await tableAgain.json()).table.id,table.table.id);
  const stockData={name:'Farinha Agent',unit:'kg',quantity:5,minQuantity:2};
  const stockProof=signAgentOperation(scope,actor,'food.stock.create',stockData,secret);
  const stockCreated=await call(endpoint(branch)+'execute',{token:stockProof.token},cookie);
  assert.equal(stockCreated.status,201,await stockCreated.clone().text());
  const item=await stockCreated.json();
  assert.equal(item.action,'food.stock.create');
  assert.equal(item.item.quantity,5);assert.equal(item.item.minQuantity,2);
  const stockAgain=await call(endpoint(branch)+'execute',{token:stockProof.token},cookie);
  assert.equal(stockAgain.status,200);
  assert.equal((await stockAgain.json()).item.id,item.item.id);
  const events=(await call(endpoint(branch)+'audit',undefined,cookie));
  assert.equal(events.status,200,await events.clone().text());
  const history=(await events.json()).events;
  assert.equal(history.length,3,'one immutable completion per action despite replay');
  assert.ok(history.every(e=>e.event==='completed'&&e.own===true));
  assert.deepEqual(new Set(history.map(e=>e.action)),new Set(['food.product.create','food.table.create','food.stock.create']));
  const runtime=new pg.Client({connectionString:u[0]});await runtime.connect();
  try{await assert.rejects(runtime.query('SELECT * FROM public.food_agent_audit_event'),e=>e.code==='42501');}
  finally{await runtime.end();}
  const audits=await owner.query('SELECT operation_key,actor,action,event FROM public.food_agent_audit_event WHERE tenant_id=$1',[tenant]);
  assert.equal(audits.rowCount,3);
  assert.ok(audits.rows.every(e=>e.actor===user&&e.event==='completed'));
  assert.equal((await owner.query('SELECT count(*)::int AS n FROM public.food_table WHERE tenant_id=$1 AND branch_id=$2 AND name=$3',[tenant,branch,tableData.name])).rows[0].n,1);
  assert.equal((await owner.query('SELECT count(*)::int AS n FROM public.food_stock_item WHERE tenant_id=$1 AND branch_id=$2 AND name=$3',[tenant,branch,stockData.name])).rows[0].n,1);

  // Durable, opt-in, read-only Agent workflows.
  const workflowUrl=endpoint(branch).replace(/agent\/$/,'')+'workflows';
  const otherWorkflow=endpoint(otherBranch).replace(/agent\/$/,'')+'workflows';
  assert.equal((await call(workflowUrl,undefined)).status,401);
  assert.equal((await call(otherWorkflow,undefined,cookie)).status,404);
  assert.equal((await call(workflowUrl,{kind:'low_stock',intervalMinutes:60,enabled:true},cookie,'https://attacker.invalid')).status,403);
  assert.equal((await call(workflowUrl,{kind:'low_stock',intervalMinutes:1,enabled:true},cookie)).status,400);
  assert.equal((await call(workflowUrl,{kind:'payment.execute',intervalMinutes:60,enabled:true},cookie)).status,400);
  assert.equal((await call(workflowUrl,{kind:'low_stock',intervalMinutes:60,enabled:true,token:'evil'},cookie)).status,400);
  const lowCfg=await call(workflowUrl,{kind:'low_stock',intervalMinutes:60,enabled:true},cookie);
  assert.equal(lowCfg.status,200,await lowCfg.clone().text());
  const low=(await lowCfg.json()).workflow;
  assert.equal(low.enabled,true);assert.equal(low.kind,'low_stock');
  const tableCfg=await call(workflowUrl,{kind:'table_attention',intervalMinutes:15,enabled:true},cookie);
  assert.equal(tableCfg.status,200,await tableCfg.clone().text());
  const tableFlow=(await tableCfg.json()).workflow;
  assert.equal(tableFlow.enabled,true);
  const initial=await call(workflowUrl,undefined,cookie);
  assert.equal(initial.status,200,await initial.clone().text());
  assert.equal((await initial.json()).workflows.length,2);
  const worker=new pg.Client({connectionString:process.env.TEST_PROVISION_DATABASE_URL});
  await worker.connect();
  try{
    assert.equal((await worker.query("SELECT has_table_privilege(current_user,'public.food_ai_workflow','SELECT,UPDATE,DELETE,INSERT') AS allowed")).rows[0].allowed,false);
    await assert.rejects(worker.query('SELECT * FROM public.food_ai_workflow'),e=>e.code==='42501');
    await assert.rejects(worker.query('SELECT public.food_ai_workflow_tick($1)',[21]),e=>e.code==='42501');
    const unauthRuntime=new pg.Client({connectionString:u[0]});await unauthRuntime.connect();
    try{await assert.rejects(unauthRuntime.query('SELECT public.food_ai_workflow_tick($1)',[12]),e=>e.code==='42501');}
    finally{await unauthRuntime.end();}
    // Artificially make the configured workflows due in this isolated database.
    await owner.query('UPDATE public.food_stock_item SET quantity=2 WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND id=$4',
      [tenant,company,branch,item.item.id]);
    await owner.query("UPDATE public.food_table SET status='blocked' WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND id=$4",
      [tenant,company,branch,table.table.id]);
    await owner.query("UPDATE public.food_ai_workflow SET next_run_at=clock_timestamp()-interval '1 minute' WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3",
      [tenant,company,branch]);
    assert.equal((await worker.query('SELECT public.food_ai_workflow_tick($1) AS count',[12])).rows[0].count,2);
    assert.equal((await worker.query('SELECT public.food_ai_workflow_tick($1) AS count',[12])).rows[0].count,0,'no duplicate execution');
    const runs=await owner.query('SELECT kind,signal_count FROM public.food_ai_workflow_run WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3',
      [tenant,company,branch]);
    assert.equal(runs.rowCount,2);
    assert.deepEqual(new Map(runs.rows.map(r=>[r.kind,r.signal_count])),new Map([['low_stock',1],['table_attention',1]]));
    const after=await call(workflowUrl,undefined,cookie);
    assert.equal(after.status,200,await after.clone().text());
    const listed=await after.json();
    assert.equal(listed.runs.length,2);
    assert.ok(listed.runs.every(e=>e.count===1&&typeof e.evaluatedAt==='string'));
    // Managers can pause a monitor; it must no longer be due.
    const paused=await call(workflowUrl,{kind:'table_attention',intervalMinutes:15,enabled:false},cookie);
    assert.equal(paused.status,200);
    assert.equal((await paused.json()).workflow.nextRunAt,null);
    await owner.query("UPDATE public.food_ai_workflow SET next_run_at=clock_timestamp()-interval '1 minute' WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND kind='low_stock'",
      [tenant,company,branch]);
    assert.equal((await worker.query('SELECT public.food_ai_workflow_tick($1) AS count',[12])).rows[0].count,1);
    // Still authorized: no Gemini key must never produce a pretend tool result.
    assert.equal((await call(endpoint(branch)+'plan',{message:'Cadastre uma pizza',consent:true},cookie)).status,503,'no Gemini key means no hidden fake tool');
    // When the creator loses manage permission, scheduled checks are auto-disabled.
    await owner.query("DELETE FROM public.food_table_permission WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND user_id=$4",
      [tenant,company,branch,user]);
    await owner.query("UPDATE public.food_ai_workflow SET next_run_at=clock_timestamp()-interval '1 minute' WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND kind='low_stock'",
      [tenant,company,branch]);
    assert.equal((await worker.query('SELECT public.food_ai_workflow_tick($1) AS count',[12])).rows[0].count,1);
    const disabled=(await owner.query("SELECT enabled,next_run_at FROM public.food_ai_workflow WHERE tenant_id=$1 AND branch_id=$2 AND kind='low_stock'",
      [tenant,branch])).rows[0];
    assert.equal(disabled.enabled,false);
    assert.equal(disabled.next_run_at,null);
  }finally{await worker.end();}

 } finally{
  child?.kill();
  await owner.query('DELETE FROM public.tenant WHERE id=$1',[tenant]).catch(()=>{});
  await identity.query('DELETE FROM public."user" WHERE id=$1',[user]).catch(()=>{});
  await identity.query('DELETE FROM public."rateLimit"').catch(()=>{});
  await owner.end();await identity.end();
 }
});
