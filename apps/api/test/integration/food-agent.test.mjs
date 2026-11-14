import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {hashPassword} from 'better-auth/crypto';
import {signFoodAgentProposal} from '../../dist/ai/agent-proposal.js';
import {signResourceProposal} from '../../dist/ai/agent-resource-proposal.js';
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
  const auditBefore=await call(endpoint(branch)+'activity',undefined,cookie);
  assert.equal(auditBefore.status,200,await auditBefore.clone().text());
  assert.equal((await auditBefore.json()).actions.length,1,'existing product operation is durably audited');
  const originalWorkflow=await call(endpoint(branch)+'workflow',undefined,cookie);
  assert.equal(originalWorkflow.status,200,await originalWorkflow.clone().text());
  assert.equal((await originalWorkflow.json()).enabled,false,'notification workflows must be disabled by default');
  assert.equal((await call(endpoint(branch)+'workflow',{enabled:true},cookie,'https://malicious.example')).status,403);
  const activated=await call(endpoint(branch)+'workflow',{enabled:true},cookie);
  assert.equal(activated.status,200,await activated.clone().text());
  assert.equal((await activated.json()).enabled,true);
  const actor={userId:user,sessionId:session,platform:null};
  const stock={name:'Farinha de trigo',unit:'kg',quantity:1,minQuantity:2};
  const signedStock=signResourceProposal(scope,actor,{action:'food.stock.create',item:stock},secret);
  assert.equal((await call(endpoint(otherBranch)+'execute',{token:signedStock.token},cookie)).status,403,'no cross-branch execution');
  const createdStock=await call(endpoint(branch)+'execute',{token:signedStock.token},cookie);
  assert.equal(createdStock.status,201,await createdStock.clone().text());
  const resultStock=await createdStock.json();
  assert.equal(resultStock.action,'food.stock.create');
  assert.equal(resultStock.resource.quantity,1);
  const stockReplay=await call(endpoint(branch)+'execute',{token:signedStock.token},cookie);
  assert.equal(stockReplay.status,200,await stockReplay.clone().text());
  assert.equal((await stockReplay.json()).resource.id,resultStock.resource.id);
  const stockRows=await owner.query('SELECT count(*)::int AS n FROM public.food_stock_item WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3',[tenant,company,branch]);
  assert.equal(stockRows.rows[0].n,1);
  const currentWorkflow=await call(endpoint(branch)+'workflow',undefined,cookie);
  assert.equal(currentWorkflow.status,200,await currentWorkflow.clone().text());
  const state=await currentWorkflow.json();
  assert.equal(state.alerts.length,1,'first low-stock entry creates one automatic notification');
  assert.equal(state.alerts[0].itemId,resultStock.resource.id);
  assert.equal(state.alerts[0].itemName,'Farinha de trigo');
  const tableDraft={name:'Mesa 12',area:'Salão',capacity:4};
  const signedTable=signResourceProposal(scope,actor,{action:'food.table.create',table:tableDraft},secret);
  const createdTable=await call(endpoint(branch)+'execute',{token:signedTable.token},cookie);
  assert.equal(createdTable.status,201,await createdTable.clone().text());
  const tableResult=await createdTable.json();
  assert.equal(tableResult.action,'food.table.create');
  assert.equal(tableResult.resource.name,'Mesa 12');
  assert.equal((await call(endpoint(branch)+'execute',{token:signedTable.token},cookie)).status,200);
  const actionHistory=await call(endpoint(branch)+'activity',undefined,cookie);
  const audited=(await actionHistory.json()).actions;
  assert.equal(audited.length,3,'every confirmed action has one immutable audit record');
  assert.deepEqual(audited.map(row=>row.action).sort(),['food.product.create','food.stock.create','food.table.create']);
  assert.equal((await call(endpoint(otherBranch)+'activity',undefined,cookie)).status,403,'do not leak audit across branches');
  assert.equal((await call(endpoint(otherBranch)+'workflow',undefined,cookie)).status,403,'do not leak alerts across branches');
  const disabled=await call(endpoint(branch)+'workflow',{enabled:false},cookie);
  assert.equal(disabled.status,200);
  assert.equal((await disabled.json()).enabled,false);
  const lowAfterDisabled=signResourceProposal(scope,actor,
   {action:'food.stock.create',item:{name:'Óleo de cozinha',unit:'l',quantity:0,minQuantity:2}},secret);
  assert.equal((await call(endpoint(branch)+'execute',{token:lowAfterDisabled.token},cookie)).status,201);
  const after=await call(endpoint(branch)+'workflow',undefined,cookie);
  assert.equal((await after.json()).alerts.length,1,'disabled rule creates no more notifications');
  const immutable=new pg.Client({connectionString:u[0]});
  await immutable.connect();
  try{
   await assert.rejects(immutable.query("UPDATE public.food_agent_action_audit SET action='food.table.create'"),error=>error.code==='42501');
   await assert.rejects(immutable.query('DELETE FROM public.food_agent_workflow_alert'),error=>error.code==='42501');
  }finally{await immutable.end();}
  assert.equal((await call(endpoint(branch)+'plan',{message:'Cadastre uma pizza',consent:true},cookie)).status,503,'no Gemini key means no hidden fake tool');
 } finally{
  child?.kill();
  await owner.query('DELETE FROM public.tenant WHERE id=$1',[tenant]).catch(()=>{});
  await identity.query('DELETE FROM public."user" WHERE id=$1',[user]).catch(()=>{});
  await identity.query('DELETE FROM public."rateLimit"').catch(()=>{});
  await owner.end();await identity.end();
 }
});
