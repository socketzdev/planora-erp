import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';
import { validateCompany } from '../../dist/platform/company-validation.js';
import { createCompanyWriteProof } from '../../dist/platform/company-write-proof.js';
import { buildQuickFoodCompany } from '../../../web/src/platform-company-quick.mjs';

const identityPool=new pg.Pool({connectionString:process.env.TEST_IDENTITY_DATABASE_URL,max:3});
test.after(async()=>{await identityPool.end();});

const urls = [process.env.TEST_DATABASE_URL, process.env.TEST_MIGRATION_DATABASE_URL, process.env.TEST_PLATFORM_CONTROL_DATABASE_URL];
for (const [index, username] of ['planora_runtime','planora_migration','planora_control'].entries()) {
  const parsed = new URL(urls[index]);
  if (!['postgres:','postgresql:'].includes(parsed.protocol) || parsed.pathname !== '/planora_test' || !['127.0.0.1','localhost','[::1]'].includes(parsed.hostname) || parsed.username !== username || parsed.search || parsed.hash) throw new Error('Teste exige banco local isolado planora_test.');
}
function totp(uri) {
  const encoded = new URL(uri).searchParams.get('secret');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const character of encoded.toUpperCase().replace(/=+$/, '')) bits += alphabet.indexOf(character).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map(byte => parseInt(byte, 2))); const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac('sha1', key).update(counter).digest(); const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0');
}
function browser() {
  const cookies = new Map(); let actor = '';
  return { setActor(value) { actor=value; }, async call(path, body, headers = {}, method) {
    const response = await fetch(`http://127.0.0.1:19887${path}`, { method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: { origin:'http://127.0.0.1:5173', 'content-type':'application/json', cookie:[...cookies].map(([key,value])=>`${key}=${value}`).join('; '), ...(actor ? {'x-planora-actor':actor} : {}), ...headers },
      ...(body === undefined ? {} : {body:JSON.stringify(body)}) });
    for (const header of response.headers.getSetCookie()) { const pair=header.split(';')[0]; const index=pair.indexOf('='); if (!pair.slice(index+1) || /max-age=0(?:;|$)/i.test(header)) cookies.delete(pair.slice(0,index)); else cookies.set(pair.slice(0,index),pair.slice(index+1)); }
    return response;
  } };
}
function cnpj() {
  const digits = [...randomBytes(8)].map(value => value % 10).concat([0,0,0,1]);
  const digit = (values, weights) => { const rest=values.reduce((sum,value,index)=>sum+value*weights[index],0)%11; return rest<2?0:11-rest; };
  digits.push(digit(digits,[5,4,3,2,9,8,7,6,5,4,3,2]));
  digits.push(digit(digits,[6,5,4,3,2,9,8,7,6,5,4,3,2]));
  return digits.join('');
}

test('cadastro administrativo é autenticado, idempotente e permanece pendente', async () => {
  const runtime = new pg.Client({connectionString:urls[0]}); const admin = new pg.Client({connectionString:urls[1]}); const control = new pg.Client({connectionString:urls[2]});
  await runtime.connect(); await admin.connect(); await control.connect();
  const id=randomUUID(), keyId=randomUUID(), limitedRole=`create_${randomUUID()}`, secret=randomBytes(32), email=`criacao-${id}@example.test`, password='Teste-seguro-35917';
  const companyName=`Teste criação ${id}`; const document=cnpj(); const createdTenants=[], createdPlans=[];
  const env={...process.env, PORT:'19887', DATABASE_URL:urls[0], PLATFORM_CONTROL_DATABASE_URL:urls[2], PLATFORM_WRITE_KEY_ID:keyId,
    PLATFORM_WRITE_SECRET:secret.toString('base64url'), PLATFORM_ACTIVATION_ENABLED:'true', BETTER_AUTH_URL:'http://127.0.0.1:19887', WEB_ORIGIN:'http://127.0.0.1:5173',
    BETTER_AUTH_SECRET:'test-only-secret-at-least-thirty-two-characters', PLATFORM_MFA_SECRET:'different-test-only-platform-secret-at-least-32-bytes'};
  delete env.SMTP_HOST; delete env.GOOGLE_CLIENT_ID; delete env.GOOGLE_CLIENT_SECRET;
  const user=browser(); user.setActor(id); let child;
  const body={name:companyName,legalName:'Empresa de Teste Ltda',document,email:'empresa@example.test',phone:'(11) 99999-9999',whatsapp:'',website:'',
    stateRegistration:'',municipalRegistration:'',address:'',city:'São Paulo',state:'SP',postalCode:'01001-000',country:'BR',timezone:'America/Sao_Paulo',currency:'BRL',locale:'pt-BR',ecosystemId:'food',segmentName:'Pizzarias'};
  try {
    await admin.query('INSERT INTO public.platform_write_key (id, secret) VALUES ($1,$2)',[keyId,secret]);
    await identityPool.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)',[id,'Teste',email]);
    await identityPool.query('INSERT INTO public.account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())',[randomUUID(),id,'credential',id,await hashPassword(password)]);
    await admin.query('INSERT INTO public.platform_administrator (user_id) VALUES ($1)',[id]);
    await admin.query('INSERT INTO public.platform_administrator_role (user_id,role_id) VALUES ($1,$2)',[id,'platform_admin']);
    child=spawn(process.execPath,['dist/main.js'],{env,stdio:'ignore'});
    for (let i=0;i<80;i++) { if (child.exitCode!==null) throw new Error('API não iniciou'); try { await user.call('/health'); break; } catch { await delay(100); } }
    const createKey=randomUUID(); const headers={'idempotency-key':createKey};
    const unauthRetryPath=`/api/platform/companies/${randomUUID()}/${randomUUID()}/provision-retry`;
    assert.equal((await user.call('/api/platform/contracts')).status,401);
    assert.equal((await user.call('/api/platform/plans')).status,401);
    assert.equal((await user.call('/api/platform/operations')).status,401);
    assert.equal((await user.call('/api/platform/companies',body,headers)).status,401);
    assert.equal((await user.call(unauthRetryPath,{}, {'idempotency-key':randomUUID()})).status,401);
    assert.equal((await user.call('/api/auth/sign-in/email',{email,password})).status,200);
    assert.equal((await user.call('/api/platform/contracts')).status,428);
    assert.equal((await user.call('/api/platform/plans')).status,428);
    assert.equal((await user.call('/api/platform/operations')).status,428);
    assert.equal((await user.call('/api/platform/companies',body,headers)).status,428);
    assert.equal((await user.call(unauthRetryPath,{}, {'idempotency-key':randomUUID()})).status,428);
    const setupResponse=await user.call('/api/auth/two-factor/enable',{password,method:'totp'}); assert.equal(setupResponse.status,200);
    const setup=await setupResponse.json();
    assert.equal((await user.call('/api/auth/two-factor/verify-totp',{code:totp(setup.totpURI)})).status,200);
    assert.equal((await user.call('/api/platform/verify-mfa',{code:totp(setup.totpURI)})).status,200);
    // Catálogo comercial versionado, protegido por MFA e papel administrativo isolado.
    const planCode='food-'+randomUUID().replace(/-/g,'').slice(0,12);
    const planInput={id:null,code:planCode,name:'Food Essencial',description:'Plano comercial de teste',
      priceCents:9900,billingPeriod:'monthly',state:'draft',expectedVersion:0};
    const planKey=randomUUID(),planHeaders={'idempotency-key':planKey};
    assert.equal((await user.call('/api/platform/plans',planInput,{...planHeaders,origin:'https://evil.example'})).status,403);
    assert.equal((await user.call('/api/platform/plans',planInput,{'idempotency-key':randomUUID(),'x-planora-actor':randomUUID()})).status,403);
    assert.equal((await user.call('/api/platform/plans',planInput)).status,400);
    assert.equal((await user.call('/api/platform/plans',{...planInput,priceCents:12.75},planHeaders)).status,400);
    assert.equal((await user.call('/api/platform/plans',{...planInput,code:'bad<script>'},planHeaders)).status,400);
    await assert.rejects(control.query('SELECT id FROM public.platform_plan'),error=>error.code==='42501');
    const planCreate=await user.call('/api/platform/plans',planInput,planHeaders);
    assert.equal(planCreate.status,201);
    const planBody=await planCreate.json();
    assert.equal(planBody.replayed,false);assert.equal(planBody.plan.version,1);
    assert.equal(planBody.plan.state,'draft');createdPlans.push(planBody.plan.id);
    const planReplay=await user.call('/api/platform/plans',planInput,planHeaders);
    assert.equal(planReplay.status,200);
    assert.equal((await planReplay.json()).replayed,true);
    const duplicateKey=await user.call('/api/platform/plans',{...planInput,priceCents:500},planHeaders);
    assert.equal(duplicateKey.status,409);assert.equal((await duplicateKey.json()).code,'IDEMPOTENCY_CONFLICT');
    const outdated={...planInput,id:planBody.plan.id,expectedVersion:1,priceCents:12990,state:'published'};
    const savedPlan=await user.call('/api/platform/plans',outdated,{'idempotency-key':randomUUID()});
    assert.equal(savedPlan.status,200);
    const updatedPlan=await savedPlan.json();
    assert.equal(updatedPlan.plan.version,2);assert.equal(updatedPlan.plan.state,'published');
    assert.equal((await user.call('/api/platform/plans',outdated,{'idempotency-key':randomUUID()})).status,409);
    const planIndex=await user.call('/api/platform/plans');
    assert.equal(planIndex.status,200);
    const planSnapshot=await planIndex.json();
    assert.ok(planSnapshot.summary.published>=1);
    assert.ok(planSnapshot.plans.some(plan=>plan.id===planBody.plan.id&&plan.priceCents===12990));
    assert.ok(planSnapshot.events.some(event=>event.planId===planBody.plan.id&&event.action==='updated'));
    assert.equal((await user.call('/api/platform/companies',body,{...headers,origin:'https://evil.example'})).status,403);
    const mismatchedActor=randomUUID();
    assert.equal((await user.call('/api/platform/companies',body,{...headers,'x-planora-actor':mismatchedActor})).status,403);
    assert.equal((await user.call(`/api/platform/company-attempts/create/${randomUUID()}`,{action:'cancel'},{'x-planora-actor':mismatchedActor})).status,403);
    assert.equal((await user.call('/api/platform/companies',body)).status,400);
    assert.equal((await user.call('/api/platform/companies',{...body,document:'11111111111'},headers)).status,400);
    const abandonedKey=randomUUID(), abandonedPath=`/api/platform/company-attempts/create/${abandonedKey}`;
    assert.equal((await user.call(abandonedPath,{action:'cancel'},{origin:'https://evil.example'})).status,403);
    assert.equal((await (await user.call(abandonedPath,{action:'status'})).json()).state,'unknown');
    assert.equal((await (await user.call(abandonedPath,{action:'cancel'})).json()).state,'cancelled');
    assert.equal((await user.call('/api/platform/companies',body,{'idempotency-key':abandonedKey})).status,409);
    assert.equal((await (await user.call(abandonedPath,{action:'status'})).json()).state,'cancelled');
    const first=await user.call('/api/platform/companies',body,headers); assert.equal(first.status,201);
    const created=await first.json(); createdTenants.push(created.tenantId);
    // The Superadmin's compact Apple modal sends the same authenticated API
    // payload with automatic BR/BRL defaults, not a separate privileged route.
    const quickPayload=buildQuickFoodCompany({
      name:`Food Rápido ${randomUUID()}`, email:'contato-rapido@example.test',
      document:'', phone:'', segmentName:'Pizzarias'
    });
    const quickKey=randomUUID(), quickHeaders={'idempotency-key':quickKey};
    const quickResponse=await user.call('/api/platform/companies',quickPayload,quickHeaders);
    assert.equal(quickResponse.status,201);
    const quickCreated=await quickResponse.json();createdTenants.push(quickCreated.tenantId);
    assert.equal(quickCreated.status,'pending');
    const quickRow=await admin.query(`SELECT t.status,c.name,p.ecosystem_id,p.segment_name,
        p.country,p.currency,p.locale,p.timezone,p.document,p.phone,j.state
      FROM public.tenant t JOIN public.company c ON c.tenant_id=t.id
      JOIN public.company_profile p ON p.tenant_id=t.id AND p.company_id=c.id
      JOIN public.platform_provision_job j ON j.tenant_id=t.id AND j.company_id=c.id
      WHERE t.id=$1 AND c.id=$2`,[quickCreated.tenantId,quickCreated.companyId]);
    assert.equal(quickRow.rowCount,1,'creation atomically persists tenant, profile and provisioning queue');
    assert.deepEqual(quickRow.rows[0],{
      status:'pending',name:quickPayload.name,ecosystem_id:'food',segment_name:'Pizzarias',
      country:'BR',currency:'BRL',locale:'pt-BR',timezone:'America/Sao_Paulo',
      document:null,phone:null,state:'queued'
    });
    const quickReplay=await user.call('/api/platform/companies',quickPayload,quickHeaders);
    assert.equal(quickReplay.status,200,'repeat click with same idempotency key must not create another company');
    assert.deepEqual((await quickReplay.json()).companyId,quickCreated.companyId);
    assert.equal(Number((await admin.query('SELECT count(*) AS n FROM public.platform_provision_job WHERE tenant_id=$1',[quickCreated.tenantId])).rows[0].n),1);
    const quickBranches=await admin.query('SELECT name FROM public.branch WHERE tenant_id=$1 AND company_id=$2',[quickCreated.tenantId,quickCreated.companyId]);
    assert.deepEqual(quickBranches.rows,[{name:'Matriz'}],'Food receives exactly one starter unit; retries must not duplicate it');
    // Contratos: não dependem do meio de pagamento e não ativam automaticamente a empresa.
    const contractInput={tenantId:created.tenantId,companyId:created.companyId,planId:planBody.plan.id,
      status:'trial',trialDays:14,expectedVersion:0};
    const contractKey=randomUUID(),contractHeader={'idempotency-key':contractKey};
    assert.equal((await user.call('/api/platform/contracts?limit=0')).status,400);
    assert.equal((await user.call('/api/platform/contracts',contractInput,{...contractHeader,origin:'https://evil.example'})).status,403);
    assert.equal((await user.call('/api/platform/contracts',contractInput,{'idempotency-key':randomUUID(),'x-planora-actor':randomUUID()})).status,403);
    assert.equal((await user.call('/api/platform/contracts',contractInput)).status,400);
    assert.equal((await user.call('/api/platform/contracts',{...contractInput,trialDays:91},contractHeader)).status,400);
    await assert.rejects(control.query('SELECT * FROM public.platform_company_contract'),error=>error.code==='42501');
    const assigned=await user.call('/api/platform/contracts',contractInput,contractHeader);
    assert.equal(assigned.status,201);
    const assignedBody=await assigned.json();
    assert.equal(assignedBody.replayed,false);
    assert.equal(assignedBody.contract.priceCents,12990);
    assert.equal(assignedBody.contract.version,1);
    assert.ok(new Date(assignedBody.contract.trialEndsAt).getTime()>Date.now());
    const sameContract=await user.call('/api/platform/contracts',contractInput,contractHeader);
    assert.equal(sameContract.status,200);assert.equal((await sameContract.json()).replayed,true);
    const conflictContract=await user.call('/api/platform/contracts',{...contractInput,status:'manual',trialDays:null},contractHeader);
    assert.equal(conflictContract.status,409);assert.equal((await conflictContract.json()).code,'IDEMPOTENCY_CONFLICT');
    const commercialIndex=await (await user.call('/api/platform/contracts?limit=100')).json();
    assert.ok(commercialIndex.summary.trial>=1);
    assert.ok(commercialIndex.contracts.some(item=>item.tenantId===created.tenantId&&item.priceCents===12990));
    assert.ok(commercialIndex.events.some(item=>item.tenantId===created.tenantId&&item.action==='assigned'));
    const stillPending=(await admin.query('SELECT status FROM public.tenant WHERE id=$1',[created.tenantId])).rows[0];
    assert.equal(stillPending.status,'pending'); // Sem ativação ou cobrança automática.
    // Expiração é interpretada pela consulta e não exige um cron perigoso para mudar permissões.
    await admin.query("UPDATE public.platform_company_contract SET trial_ends_at=clock_timestamp()-interval '1 minute' WHERE tenant_id=$1 AND company_id=$2",
      [created.tenantId,created.companyId]);
    const expiredContract=(await (await user.call('/api/platform/contracts')).json()).contracts
      .find(item=>item.tenantId===created.tenantId);
    assert.equal(expiredContract.effectiveStatus,'expired');
    const manualContract={...contractInput,status:'manual',trialDays:null,expectedVersion:1};
    const manualResponse=await user.call('/api/platform/contracts',manualContract,{'idempotency-key':randomUUID()});
    assert.equal(manualResponse.status,200);
    const manualSaved=await manualResponse.json();
    assert.equal(manualSaved.contract.status,'manual');
    assert.equal(manualSaved.contract.version,2);
    assert.equal(manualSaved.contract.trialEndsAt,null);
    assert.equal((await user.call('/api/platform/contracts',manualContract,{'idempotency-key':randomUUID()})).status,409);

    // Ativação humana: empresa separada evita afetar os testes de retry do tenant original.
    const activationTenant=randomUUID(),activationCompany=randomUUID();
    createdTenants.push(activationTenant);
    const activationPath=`/api/platform/companies/${activationTenant}/${activationCompany}`;
    await admin.query('INSERT INTO public.tenant(id,name,status) VALUES($1,$2,$3)',
      [activationTenant,'Tenant sob aprovação','pending']);
    await admin.query('INSERT INTO public.company(tenant_id,id,name) VALUES($1,$2,$3)',
      [activationTenant,activationCompany,'Unidade pronta para revisão']);
    await admin.query(`INSERT INTO public.company_profile (
      tenant_id,company_id,legal_name,document,email,phone,whatsapp,website,state_registration,
      municipal_registration,address,city,state,postal_code,country,timezone,currency,locale,ecosystem_id,segment_name)
      SELECT $1,$2,legal_name,$3,email,phone,whatsapp,website,state_registration,
      municipal_registration,address,city,state,postal_code,country,timezone,currency,locale,ecosystem_id,segment_name
      FROM public.company_profile WHERE tenant_id=$4 AND company_id=$5`,
      [activationTenant,activationCompany,cnpj(),created.tenantId,created.companyId]);
    await admin.query(`INSERT INTO public.tenant_membership(tenant_id,user_id,status) VALUES($1,$2,'active')`,
      [activationTenant,id]);
    await admin.query('INSERT INTO public.membership_company_scope(tenant_id,user_id,company_id) VALUES($1,$2,$3)',
      [activationTenant,id,activationCompany]);
    await admin.query(`INSERT INTO public.platform_owner_link(
      tenant_id,company_id,user_id,status,request_key,created_by,expires_at,resolved_by,resolved_at)
      VALUES($1,$2,$3,'accepted',$4,$3,clock_timestamp()+interval '7 days',$3,clock_timestamp())`,
      [activationTenant,activationCompany,id,randomUUID()]);
    await admin.query(`INSERT INTO public.platform_company_contract(
      tenant_id,company_id,plan_id,status,plan_name,price_cents,currency,billing_period)
      SELECT $1,$2,plan_id,'manual',plan_name,price_cents,currency,billing_period
      FROM public.platform_company_contract WHERE tenant_id=$3 AND company_id=$4`,
      [activationTenant,activationCompany,created.tenantId,created.companyId]);
    await admin.query(`UPDATE public.platform_provision_step SET state='completed'
      WHERE job_id=(SELECT id FROM public.platform_provision_job WHERE tenant_id=$1 AND company_id=$2)
        AND step='validate'`,[activationTenant,activationCompany]);
    await admin.query(`UPDATE public.platform_provision_job SET state='blocked',blocked_reason='PLAN_REQUIRED'
      WHERE tenant_id=$1 AND company_id=$2`,[activationTenant,activationCompany]);

    const activationReady=await user.call(activationPath+'/activation-readiness');
    assert.equal(activationReady.status,200);
    const preflight=(await activationReady.json()).readiness;
    assert.equal(preflight.readyForManualApproval,true);
    assert.deepEqual(preflight.blockers,[]);
    assert.equal(preflight.financialProof,'not_verified');
    const activationBody={approvalToken:preflight.approvalToken,confirmation:'ATIVAR EMPRESA'};
    assert.equal((await user.call(activationPath+'/activate',activationBody,
      {'idempotency-key':randomUUID(),origin:'https://evil.example'})).status,403);
    assert.equal((await user.call(activationPath+'/activate',activationBody,
      {'idempotency-key':randomUUID(),'x-planora-actor':randomUUID()})).status,403);
    assert.equal((await user.call(activationPath+'/activate',{...activationBody,confirmation:'sim'},
      {'idempotency-key':randomUUID()})).status,400);
    assert.equal((await user.call(activationPath+'/activate',activationBody)).status,400);

    // Tornar o contrato inelegível após a prévia: ativação deve falhar e não conceder acesso.
    await admin.query(`UPDATE public.platform_company_contract SET status='cancelled'
      WHERE tenant_id=$1 AND company_id=$2`,[activationTenant,activationCompany]);
    const staleActivation=await user.call(activationPath+'/activate',activationBody,
      {'idempotency-key':randomUUID()});
    assert.equal(staleActivation.status,409);
    assert.equal((await staleActivation.json()).code,'STATE_CONFLICT');
    assert.equal((await admin.query('SELECT status FROM public.tenant WHERE id=$1',[activationTenant])).rows[0].status,'pending');
    await admin.query(`UPDATE public.platform_company_contract SET status='manual'
      WHERE tenant_id=$1 AND company_id=$2`,[activationTenant,activationCompany]);
    const refreshed=(await (await user.call(activationPath+'/activation-readiness')).json()).readiness;
    assert.equal(refreshed.readyForManualApproval,true);
    const keyActivation=randomUUID();
    const activated=await Promise.all([0,1].map(()=>user.call(activationPath+'/activate',
      {approvalToken:refreshed.approvalToken,confirmation:'ATIVAR EMPRESA'},
      {'idempotency-key':keyActivation})));
    assert.deepEqual(activated.map(r=>r.status).sort(),[200,200]);
    const activationResults=await Promise.all(activated.map(r=>r.json()));
    assert.deepEqual(activationResults.map(r=>r.replayed).sort(),[false,true]);
    assert.ok(activationResults.every(r=>r.status==='active'&&r.auditRecorded===true));
    assert.equal((await admin.query('SELECT status FROM public.tenant WHERE id=$1',[activationTenant])).rows[0].status,'active');
    const steps=(await admin.query(`SELECT s.state AS state FROM public.platform_provision_step s
      JOIN public.platform_provision_job j ON j.id=s.job_id
      WHERE j.tenant_id=$1 AND j.company_id=$2 ORDER BY s.position`,
      [activationTenant,activationCompany])).rows;
    assert.deepEqual(steps.map(r=>r.state),['completed','completed','completed','completed']);
    const job=(await admin.query('SELECT state,blocked_reason FROM public.platform_provision_job WHERE tenant_id=$1',
      [activationTenant])).rows[0];
    assert.deepEqual(job,{state:'completed',blocked_reason:null});
    assert.equal((await admin.query(`SELECT count(*)::int AS total FROM public.platform_activation_decision_audit
      WHERE tenant_id=$1 AND company_id=$2`,[activationTenant,activationCompany])).rows[0].total,1);
    assert.equal((await user.call(activationPath+'/activate',
      {approvalToken:refreshed.approvalToken,confirmation:'ATIVAR EMPRESA'},
      {'idempotency-key':randomUUID()})).status,409);
    await assert.rejects(control.query('SELECT * FROM public.platform_activation_decision_audit'),
      e=>e.code==='42501');

    const operationsResponse=await user.call('/api/platform/operations?limit=20');
    assert.equal(operationsResponse.status,200);
    const operationsSnapshot=await operationsResponse.json();
    assert.ok(operationsSnapshot.summary.companies>=1);
    assert.ok(operationsSnapshot.summary.jobs>=1);
    assert.ok(operationsSnapshot.summary.queued>=1);
    assert.ok(operationsSnapshot.jobs.some(job=>job.tenantId===created.tenantId && job.companyId===created.companyId
      && job.state==='queued' && job.steps.length===4));
    assert.ok(operationsSnapshot.events.some(event=>event.tenantId===created.tenantId && event.event==='queued'));
    assert.equal((await user.call('/api/platform/operations?limit=0')).status,400);
    assert.equal((await user.call('/api/platform/operations?limit=101')).status,400);
    assert.equal((await user.call('/api/platform/operations?limit=oops')).status,400);
    const operationsAudits=await admin.query('SELECT COUNT(*)::int AS count FROM public.platform_operations_audit WHERE actor_user_id=$1',[id]);
    assert.ok(operationsAudits.rows[0].count>=1);
    assert.equal(created.status,'pending'); assert.match(created.companyId,/^[0-9a-f-]{36}$/);
    const createStatus=await (await user.call(`/api/platform/company-attempts/create/${createKey}`,{action:'cancel'})).json();
    assert.deepEqual(createStatus,{state:'completed',tenantId:created.tenantId,companyId:created.companyId});
    const retry=await user.call('/api/platform/companies',body,headers); assert.equal(retry.status,200);
    assert.deepEqual(await retry.json(),{...created,replayed:true});
    const detailPath=`/api/platform/companies/${created.tenantId}/${created.companyId}`;
    const details=await user.call(detailPath); assert.equal(details.status,200);
    const detail=(await details.json()).company;
    assert.equal(detail.name,companyName); assert.equal(detail.document,document); assert.equal(detail.version,1); assert.equal(detail.tenantStatus,'pending');
    assert.equal(detail.provisioning.state,'queued');
    assert.deepEqual(detail.provisioning.steps.map(step=>step.state),['waiting','waiting','waiting','waiting']);
    await admin.query("UPDATE public.platform_provision_job SET state='failed',last_error_code='REGISTRATION_INVALID' WHERE tenant_id=$1",[created.tenantId]);
    const failedOps=await (await user.call('/api/platform/operations?limit=20')).json();
    assert.ok(failedOps.summary.failed>=1);
    assert.ok(failedOps.jobs.some(job=>job.tenantId===created.tenantId && job.state==='failed'
      && job.lastErrorCode==='REGISTRATION_INVALID'));
    const retryPath=`${detailPath}/provision-retry`;
    const provisionKey=randomUUID(), provisionHeaders={'idempotency-key':provisionKey};
    assert.equal((await user.call(retryPath,{}, {origin:'https://evil.example',...provisionHeaders})).status,403);
    assert.equal((await user.call(retryPath,{}, {'x-planora-actor':mismatchedActor,...provisionHeaders})).status,403);
    assert.equal((await user.call(retryPath,{})).status,400);
    const retries=await Promise.all([user.call(retryPath,{},provisionHeaders),user.call(retryPath,{},provisionHeaders)]);
    assert.deepEqual(retries.map(response=>response.status),[200,200]);
    assert.deepEqual(await retries[0].json(),{result:'accepted'});
    assert.equal((await admin.query("SELECT count(*)::integer AS n FROM public.platform_provision_event WHERE event='retry_requested' AND actor_user_id=$1",[id])).rows[0].n,1);
    await admin.query("UPDATE public.platform_provision_job SET state='failed',attempts=5,last_error_code='REGISTRATION_INVALID' WHERE tenant_id=$1",[created.tenantId]);
    assert.deepEqual(await (await user.call(retryPath,{},provisionHeaders)).json(),{result:'accepted'});
    const afterReplay=(await admin.query('SELECT state,attempts FROM public.platform_provision_job WHERE tenant_id=$1',[created.tenantId])).rows[0];
    assert.deepEqual(afterReplay,{state:'failed',attempts:5});
    const newAttempt={'idempotency-key':randomUUID()};
    assert.equal((await user.call(retryPath,{},newAttempt)).status,200);
    await admin.query("UPDATE public.platform_provision_job SET state='blocked',blocked_reason='OWNER_AND_PLAN_REQUIRED' WHERE tenant_id=$1",[created.tenantId]);
    assert.equal((await user.call(retryPath,{}, {'idempotency-key':randomUUID()})).status,409);
    await admin.query("UPDATE public.platform_provision_job SET state='queued',blocked_reason=NULL WHERE tenant_id=$1",[created.tenantId]);
    await admin.query("UPDATE public.tenant SET status='active' WHERE id=$1",[created.tenantId]);
    assert.equal((await user.call(retryPath,{}, {'idempotency-key':randomUUID()})).status,409);
    await admin.query("UPDATE public.tenant SET status='pending' WHERE id=$1",[created.tenantId]);
    assert.equal((await admin.query("SELECT count(*)::integer AS n FROM public.platform_provision_event WHERE event='retry_requested' AND actor_user_id=$1",[id])).rows[0].n,2);
    const retryErrors=await admin.query("SELECT previous_error_code FROM public.platform_provision_event WHERE event='retry_requested' AND actor_user_id=$1 ORDER BY occurred_at",[id]);
    assert.deepEqual(retryErrors.rows,[{previous_error_code:'REGISTRATION_INVALID'},{previous_error_code:'REGISTRATION_INVALID'}]);
    const raceTenant=randomUUID(), raceCompany=randomUUID(); createdTenants.push(raceTenant);
    await admin.query("INSERT INTO public.tenant (id,name,status) VALUES ($1,'Empresa sintética','pending')",[raceTenant]);
    await admin.query("INSERT INTO public.company (tenant_id,id,name) VALUES ($1,$2,'Empresa sintética')",[raceTenant,raceCompany]);
    await admin.query("INSERT INTO public.company_profile (tenant_id,company_id,email,country,timezone,currency,locale,ecosystem_id,segment_name) VALUES ($1,$2,'teste@example.test','BR','America/Sao_Paulo','BRL','pt-BR','food','Pizzarias')",[raceTenant,raceCompany]);
    await admin.query("UPDATE public.platform_provision_job SET state='failed',last_error_code='REGISTRATION_INVALID' WHERE tenant_id=ANY($1::uuid[])",[[created.tenantId,raceTenant]]);
    const eventCount=async()=>Number((await admin.query("SELECT count(*) FROM public.platform_provision_event e JOIN public.platform_provision_job j ON j.id=e.job_id WHERE e.event='retry_requested' AND j.tenant_id=ANY($1::uuid[])",[[created.tenantId,raceTenant]])).rows[0].count);
    const beforeRace=await eventCount();
    const sharedKey=randomUUID();
    const sameKeyDifferentJobs=await Promise.all([retryPath,`/api/platform/companies/${raceTenant}/${raceCompany}/provision-retry`].map(path=>user.call(path,{}, {'idempotency-key':sharedKey})));
    assert.deepEqual(sameKeyDifferentJobs.map(response=>response.status).sort(),[200,409]);
    assert.equal((await admin.query('SELECT count(*)::integer AS n FROM public.platform_provision_retry_request WHERE actor_user_id=$1 AND idempotency_key=$2',[id,sharedKey])).rows[0].n,1);
    const raceStates=await admin.query('SELECT state FROM public.platform_provision_job WHERE tenant_id=ANY($1::uuid[]) ORDER BY state',[[created.tenantId,raceTenant]]);
    assert.deepEqual(raceStates.rows,[{state:'failed'},{state:'queued'}]);
    assert.equal(await eventCount(),beforeRace+1);
    const editKey=randomUUID(); const changed={...body,city:'Campinas'};
    assert.equal((await user.call(detailPath,{version:1,data:changed},{'idempotency-key':editKey,'x-planora-actor':mismatchedActor},'PATCH')).status,403);
    const edit=await user.call(detailPath,{version:1,data:changed},{'idempotency-key':editKey},'PATCH');
    assert.equal(edit.status,200); const editResult=await edit.json(); assert.equal(editResult.version,2); assert.equal(editResult.replayed,false);
    const editStatus=await (await user.call(`/api/platform/company-attempts/update/${editKey}`,{action:'status'})).json();
    assert.deepEqual(editStatus,{state:'completed',tenantId:created.tenantId,companyId:created.companyId,version:2});
    const editRetry=await user.call(detailPath,{version:1,data:changed},{'idempotency-key':editKey},'PATCH');
    assert.equal(editRetry.status,200); assert.deepEqual(await editRetry.json(),{...editResult,replayed:true});
    const stale=await user.call(detailPath,{version:1,data:{...body,city:'Santos'}},{'idempotency-key':randomUUID()},'PATCH');
    assert.equal(stale.status,409); assert.equal((await stale.json()).code,'VERSION_CONFLICT');
    const cancelledEditKey=randomUUID(), cancelledEditPath=`/api/platform/company-attempts/update/${cancelledEditKey}`;
    assert.equal((await (await user.call(cancelledEditPath,{action:'cancel'})).json()).state,'cancelled');
    assert.equal((await user.call(detailPath,{version:2,data:{...body,city:'Santos'}},{'idempotency-key':cancelledEditKey},'PATCH')).status,409);
    const changedDetails=await user.call(detailPath); assert.equal((await changedDetails.json()).company.city,'Campinas');
    const different=await user.call('/api/platform/companies',{...body,name:companyName+' alterada'},headers); assert.equal(different.status,409);
    const duplicate=await user.call('/api/platform/companies',{...body,name:companyName+' outra'}, {'idempotency-key':randomUUID()}); assert.equal(duplicate.status,409);
    const concurrentKey=randomUUID(); const concurrentBody={...body,name:companyName+' concorrente',document:''};
    const concurrent=await Promise.all(Array.from({length:4},()=>user.call('/api/platform/companies',concurrentBody,{'idempotency-key':concurrentKey})));
    assert.deepEqual(concurrent.map(response=>response.status).sort(),[200,200,200,201]);
    const concurrentData=await Promise.all(concurrent.map(response=>response.json()));
    assert.equal(new Set(concurrentData.map(value=>value.tenantId)).size,1);
    assert.equal(new Set(concurrentData.map(value=>value.companyId)).size,1);
    createdTenants.push(concurrentData[0].tenantId);
    const competingDocument=cnpj();
    const competing=await Promise.all([1,2].map(index=>user.call('/api/platform/companies',{...body,name:companyName+` duplicada ${index}`,document:competingDocument},{'idempotency-key':randomUUID()})));
    assert.deepEqual(competing.map(response=>response.status).sort(),[201,409]);
    const winner=await competing.find(response=>response.status===201).json(); createdTenants.push(winner.tenantId);
    const duplicateEdit=await user.call(detailPath,{version:2,data:{...changed,document:competingDocument}},{'idempotency-key':randomUUID()},'PATCH');
    assert.equal(duplicateEdit.status,409);
    const updates=await Promise.all(['Santos','Curitiba'].map(city=>user.call(detailPath,{version:2,data:{...changed,city}},{'idempotency-key':randomUUID()},'PATCH')));
    assert.deepEqual(updates.map(response=>response.status).sort(),[200,409]);
    assert.equal((await updates.find(response=>response.status===409).json()).code,'VERSION_CONFLICT');
    const afterRace=(await (await user.call(detailPath)).json()).company; assert.equal(afterRace.version,3);
    const legacyTenant=randomUUID(), legacyCompany=randomUUID(); createdTenants.push(legacyTenant);
    await admin.query('INSERT INTO public.tenant (id,name,status) VALUES ($1,$2,$3)',[legacyTenant,companyName+' legado','suspended']);
    await admin.query('INSERT INTO public.company (tenant_id,id,name) VALUES ($1,$2,$3)',[legacyTenant,legacyCompany,companyName+' legado']);
    const legacyPath=`/api/platform/companies/${legacyTenant}/${legacyCompany}`;
    const legacy=(await (await user.call(legacyPath)).json()).company; assert.equal(legacy.version,0); assert.equal(legacy.profileAvailable,false);
    const legacyEdit=await user.call(legacyPath,{version:0,data:{...body,name:companyName+' legado',document:''}},{'idempotency-key':randomUUID()},'PATCH');
    assert.equal(legacyEdit.status,200); assert.equal((await legacyEdit.json()).version,1);
    assert.equal((await admin.query('SELECT status FROM public.tenant WHERE id=$1',[legacyTenant])).rows[0].status,'suspended');
    const alpha=await user.call('/api/platform/companies',{...body,name:companyName+' alfanumérica',document:'12.abc.345/01de-35'},{'idempotency-key':randomUUID()});
    assert.equal(alpha.status,201); const alphaCreated=await alpha.json(); createdTenants.push(alphaCreated.tenantId);
    const alphaRecord=await admin.query('SELECT document FROM public.company_profile WHERE tenant_id=$1',[alphaCreated.tenantId]);
    assert.equal(alphaRecord.rows[0].document,'12ABC34501DE35');
    assert.equal((await user.call('/api/platform/companies',{...body,name:companyName+' duplicada alfanumérica',document:'12.ABC.345/01DE-35'},{'idempotency-key':randomUUID()})).status,409);
    const row=await admin.query('SELECT t.status, c.name, p.document FROM public.tenant t JOIN public.company c ON c.tenant_id=t.id JOIN public.company_profile p ON p.tenant_id=c.tenant_id AND p.company_id=c.id WHERE t.id=$1',[created.tenantId]);
    assert.deepEqual(row.rows,[{status:'pending',name:companyName,document}]);
    await assert.rejects(control.query('SELECT * FROM public.company_profile'),error=>error.code==='42501');
    await assert.rejects(runtime.query('INSERT INTO public.company (tenant_id,name) VALUES ($1,$2)',[created.tenantId,'Fraude']),error=>error.code==='42501');
    await admin.query('INSERT INTO public.tenant_membership (tenant_id,user_id) VALUES ($1,$2)',[created.tenantId,id]);
    assert.equal((await user.call(`/api/tenant-contexts/${created.tenantId}`)).status,404);
    const audit=await admin.query('SELECT event,actor_user_id FROM public.platform_company_write_audit WHERE tenant_id=$1 ORDER BY occurred_at',[created.tenantId]);
    assert.deepEqual(audit.rows,[{event:'company_created',actor_user_id:id},{event:'company_updated',actor_user_id:id},{event:'company_updated',actor_user_id:id}]);
    const auditChanges=await admin.query("SELECT changed_fields,previous_version,result_version FROM public.platform_company_write_audit WHERE tenant_id=$1 AND event='company_updated' ORDER BY occurred_at",[created.tenantId]);
    assert.deepEqual(auditChanges.rows,[{changed_fields:['city'],previous_version:1,result_version:2},{changed_fields:['city'],previous_version:2,result_version:3}]);

    const session=(await (await user.call('/api/auth/get-session')).json()).session.id;
    const state=(await admin.query(`SELECT a.grant_id,u.mfa_generation,COALESCE((SELECT json_agg(json_build_array(r.id,r.policy_generation::text) ORDER BY r.id)::text FROM public.platform_administrator_role ar JOIN public.platform_role r ON r.id=ar.role_id WHERE ar.user_id=u.id),'[]') AS roles FROM public.platform_administrator a JOIN public."user" u ON u.id=a.user_id WHERE u.id=$1`,[id])).rows[0];
    const context={actor:id,session,grantId:state.grant_id,mfaGeneration:state.mfa_generation,roleState:state.roles};
    const foreignActor=randomUUID(), foreignKey=randomUUID();
    await admin.query('INSERT INTO public.platform_company_request (actor_user_id,idempotency_key,payload_hash,cancelled_at) VALUES ($1,$2,$3,now())',[foreignActor,foreignKey,'0'.repeat(64)]);
    try { assert.equal((await (await user.call(`/api/platform/company-attempts/create/${foreignKey}`,{action:'status'})).json()).state,'unknown'); }
    finally { await admin.query('DELETE FROM public.platform_company_request WHERE actor_user_id=$1',[foreignActor]); }
    const recoveryKey=randomUUID(); const recoveryPayload=JSON.stringify({kind:'create',key:recoveryKey,operation:'status'});
    const recoveryProof=createCompanyWriteProof(context,recoveryPayload,recoveryKey,keyId,secret.toString('base64url'),'company.attempt');
    await assert.rejects(control.query('SELECT public.platform_company_attempt($1,$2,$3)',[recoveryProof.assertion,'0'.repeat(64),recoveryPayload]),error=>error.code==='42501');
    assert.equal((await control.query('SELECT public.platform_company_attempt($1,$2,$3) AS result',[recoveryProof.assertion,recoveryProof.signature,recoveryPayload])).rows[0].result.state,'unknown');
    await assert.rejects(control.query('SELECT public.platform_company_attempt($1,$2,$3)',[recoveryProof.assertion,recoveryProof.signature,recoveryPayload]),error=>error.code==='42501');
    const detailPayload=JSON.stringify({tenantId:created.tenantId,companyId:created.companyId});
    const detailProof=createCompanyWriteProof(context,detailPayload,randomUUID(),keyId,secret.toString('base64url'),'company.details');
    await assert.rejects(control.query('SELECT public.platform_company_details($1,$2,$3)',[detailProof.assertion,'0'.repeat(64),detailPayload]),error=>error.code==='42501');
    await assert.rejects(control.query('SELECT public.platform_company_details($1,$2,$3)',[detailProof.assertion,detailProof.signature,detailPayload+' ']),error=>error.code==='42501');
    assert.equal((await control.query('SELECT public.platform_company_details($1,$2,$3) AS company',[detailProof.assertion,detailProof.signature,detailPayload])).rows[0].company.id,created.companyId);
    await assert.rejects(control.query('SELECT public.platform_company_details($1,$2,$3)',[detailProof.assertion,detailProof.signature,detailPayload]),error=>error.code==='42501');
    await assert.rejects(control.query('SELECT * FROM public.platform_company_update($1,$2,$3)',[detailProof.assertion,detailProof.signature,detailPayload]),error=>error.code==='42501');
    const wrongRetryAction=createCompanyWriteProof(context,detailPayload,randomUUID(),keyId,secret.toString('base64url'),'company.details');
    await assert.rejects(control.query('SELECT public.platform_provision_retry($1,$2,$3)',[wrongRetryAction.assertion,wrongRetryAction.signature,detailPayload]),error=>error.code==='42501');
    const invalidRetryProof=createCompanyWriteProof(context,detailPayload,randomUUID(),keyId,secret.toString('base64url'),'company.provision.retry');
    await assert.rejects(control.query('SELECT public.platform_provision_retry($1,$2,$3)',[invalidRetryProof.assertion,'0'.repeat(64),detailPayload]),error=>error.code==='42501');
    const conflictingData=validateCompany({...body,city:'Campinas',document:competingDocument}); assert.equal(conflictingData.ok,true);
    const conflictPayload=JSON.stringify({tenantId:created.tenantId,companyId:created.companyId,version:3,data:conflictingData.value});
    const conflictProof=createCompanyWriteProof(context,conflictPayload,randomUUID(),keyId,secret.toString('base64url'),'company.update');
    await assert.rejects(control.query('SELECT * FROM public.platform_company_update($1,$2,$3)',[conflictProof.assertion,'0'.repeat(64),conflictPayload]),error=>error.code==='42501');
    await assert.rejects(control.query('SELECT * FROM public.platform_company_update($1,$2,$3)',[conflictProof.assertion,conflictProof.signature,conflictPayload+' ']),error=>error.code==='42501');
    const conflictResult=await control.query('SELECT * FROM public.platform_company_update($1,$2,$3)',[conflictProof.assertion,conflictProof.signature,conflictPayload]);
    assert.equal(conflictResult.rows[0].error_code,'COMPANY_CONFLICT');
    assert.equal(JSON.stringify(conflictResult.rows).includes(competingDocument),false);
    await assert.rejects(control.query('SELECT * FROM public.platform_company_update($1,$2,$3)',[conflictProof.assertion,conflictProof.signature,conflictPayload]),error=>error.code==='42501');
    const stalePayload=JSON.stringify({tenantId:created.tenantId,companyId:created.companyId,version:1,data:conflictingData.value});
    const staleProof=createCompanyWriteProof(context,stalePayload,randomUUID(),keyId,secret.toString('base64url'),'company.update');
    assert.equal((await control.query('SELECT * FROM public.platform_company_update($1,$2,$3)',[staleProof.assertion,staleProof.signature,stalePayload])).rows[0].error_code,'VERSION_CONFLICT');
    await assert.rejects(control.query('SELECT * FROM public.platform_company_update($1,$2,$3)',[staleProof.assertion,staleProof.signature,stalePayload]),error=>error.code==='42501');
    const checked=validateCompany({...body,name:companyName+' assinado',document:''}); assert.equal(checked.ok,true);
    const payload=JSON.stringify(checked.value); const proof=createCompanyWriteProof(context,payload,randomUUID(),keyId,secret.toString('base64url'));
    const racingKey=randomUUID(), racingProof=createCompanyWriteProof(context,payload,racingKey,keyId,secret.toString('base64url'));
    await control.query('BEGIN');
    try {
      const racingResult=await control.query('SELECT * FROM public.platform_company_create($1,$2,$3)',[racingProof.assertion,racingProof.signature,payload]);
      createdTenants.push(racingResult.rows[0].tenant_id);
      const cancelling=user.call(`/api/platform/company-attempts/create/${racingKey}`,{action:'cancel'});
      await delay(250);
      await control.query('COMMIT');
      const resolved=await cancelling; assert.equal(resolved.status,200);
      assert.equal((await resolved.json()).state,'completed');
    } catch (error) { await control.query('ROLLBACK'); throw error; }
    const rollbackKey=randomUUID(), rollbackProof=createCompanyWriteProof(context,payload,rollbackKey,keyId,secret.toString('base64url'));
    await control.query('BEGIN');
    try {
      await control.query('SELECT * FROM public.platform_company_create($1,$2,$3)',[rollbackProof.assertion,rollbackProof.signature,payload]);
      const cancelling=user.call(`/api/platform/company-attempts/create/${rollbackKey}`,{action:'cancel'});
      await delay(250);
      await control.query('ROLLBACK');
      const resolved=await cancelling; assert.equal(resolved.status,200);
      assert.equal((await resolved.json()).state,'cancelled');
      assert.equal((await user.call('/api/platform/companies',checked.value,{'idempotency-key':rollbackKey})).status,409);
    } catch (error) { await control.query('ROLLBACK'); throw error; }
    const operations=[
      ['company.create','SELECT * FROM public.platform_company_create($1,$2,$3)',payload],
      ['company.details','SELECT public.platform_company_details($1,$2,$3)',detailPayload],
      ['company.update','SELECT * FROM public.platform_company_update($1,$2,$3)',conflictPayload],
      ['company.provision.retry','SELECT public.platform_provision_retry($1,$2,$3)',detailPayload],
    ];
    await assert.rejects(control.query('SELECT * FROM public.platform_company_create($1,$2,$3)',[proof.assertion,'0'.repeat(64),payload]),error=>error.code==='42501');
    await assert.rejects(control.query('SELECT * FROM public.platform_company_create($1,$2,$3)',[proof.assertion,proof.signature,payload+' ']),error=>error.code==='42501');
    const duplicatePayload=JSON.stringify(validateCompany({...body,name:companyName+' duplicada direta'}).value);
    const duplicateProof=createCompanyWriteProof(context,duplicatePayload,randomUUID(),keyId,secret.toString('base64url'));
    const duplicateResult=await control.query('SELECT * FROM public.platform_company_create($1,$2,$3)',[duplicateProof.assertion,duplicateProof.signature,duplicatePayload]);
    assert.equal(duplicateResult.rows[0].error_code,'COMPANY_CONFLICT');
    assert.equal(JSON.stringify(duplicateResult.rows).includes(document),false);
    await assert.rejects(control.query('SELECT * FROM public.platform_company_create($1,$2,$3)',[duplicateProof.assertion,duplicateProof.signature,duplicatePayload]),error=>error.code==='42501');
    const expiredData={...JSON.parse(proof.assertion),issuedAt:Date.now()-120000};
    const expired=JSON.stringify(expiredData); const expiredSignature=createHmac('sha256',secret).update(expired).digest('hex');
    await assert.rejects(control.query('SELECT * FROM public.platform_company_create($1,$2,$3)',[expired,expiredSignature,payload]),error=>error.code==='42501');
    const signed=await control.query('SELECT * FROM public.platform_company_create($1,$2,$3)',[proof.assertion,proof.signature,payload]);
    createdTenants.push(signed.rows[0].tenant_id);
    await assert.rejects(control.query('SELECT * FROM public.platform_company_create($1,$2,$3)',[proof.assertion,proof.signature,payload]),error=>error.code==='42501');
    const unsafeFunction=`test_definer_${id.replaceAll('-','_')}`;
    try {
      await admin.query(`CREATE FUNCTION public.${unsafeFunction}() RETURNS integer LANGUAGE sql SECURITY DEFINER AS 'SELECT 1'`);
      const unsafe=createCompanyWriteProof(context,payload,randomUUID(),keyId,secret.toString('base64url'));
      await assert.rejects(control.query('SELECT * FROM public.platform_company_create($1,$2,$3)',[unsafe.assertion,unsafe.signature,payload]),error=>error.code==='42501');
    } finally { await admin.query(`DROP FUNCTION IF EXISTS public.${unsafeFunction}()`); }
    try {
      await admin.query(`CREATE FUNCTION public.${unsafeFunction}() RETURNS integer LANGUAGE sql AS 'SELECT 1'`);
      await admin.query(`REVOKE ALL ON FUNCTION public.${unsafeFunction}() FROM PUBLIC`);
      await admin.query(`GRANT EXECUTE ON FUNCTION public.${unsafeFunction}() TO planora_control`);
      const unsafe=createCompanyWriteProof(context,payload,randomUUID(),keyId,secret.toString('base64url'));
      await assert.rejects(control.query('SELECT * FROM public.platform_company_create($1,$2,$3)',[unsafe.assertion,unsafe.signature,payload]),error=>error.code==='42501');
    } finally { await admin.query(`DROP FUNCTION IF EXISTS public.${unsafeFunction}()`); }
    const unsafeSchema=`test_schema_${id.replaceAll('-','_')}`;
    try {
      await admin.query(`CREATE SCHEMA ${unsafeSchema}`);
      await admin.query(`CREATE TABLE ${unsafeSchema}.private_data (id integer)`);
      await admin.query(`GRANT USAGE ON SCHEMA ${unsafeSchema} TO planora_control`);
      await admin.query(`GRANT SELECT (id) ON ${unsafeSchema}.private_data TO planora_control`);
      const unsafe=createCompanyWriteProof(context,payload,randomUUID(),keyId,secret.toString('base64url'));
      await assert.rejects(control.query('SELECT * FROM public.platform_company_create($1,$2,$3)',[unsafe.assertion,unsafe.signature,payload]),error=>error.code==='42501');
    } finally { await admin.query(`DROP SCHEMA IF EXISTS ${unsafeSchema} CASCADE`); }
    await admin.query('BEGIN');
    try {
      await admin.query('UPDATE public.platform_write_key SET enabled=false WHERE id=$1',[keyId]);
      for (const [action,query,operationPayload] of operations) {
        const inFlight=createCompanyWriteProof(context,operationPayload,randomUUID(),keyId,secret.toString('base64url'),action);
        await assert.rejects(control.query(query,[inFlight.assertion,inFlight.signature,operationPayload]),error=>error.code==='55P03');
      }
    } finally { await admin.query('ROLLBACK'); }
    for (const [statement,values] of [
      ['DELETE FROM public.session WHERE id=$1',[session]],
      ['UPDATE public.platform_administrator SET enabled=false WHERE user_id=$1',[id]],
      ['UPDATE public."user" SET "twoFactorEnabled"=false WHERE id=$1',[id]],
      ['SELECT id FROM public.platform_role WHERE id=$1 FOR UPDATE',['platform_admin']],
    ]) {
      await admin.query('BEGIN');
      try {
        await admin.query(statement,values);
        for (const [action,query,operationPayload] of operations) {
          const inFlight=createCompanyWriteProof(context,operationPayload,randomUUID(),keyId,secret.toString('base64url'),action);
          await assert.rejects(control.query(query,[inFlight.assertion,inFlight.signature,operationPayload]),error=>error.code==='55P03');
        }
      } finally { await admin.query('ROLLBACK'); }
    }
    await control.query('BEGIN');
    try {
      const inFlight=createCompanyWriteProof(context,payload,randomUUID(),keyId,secret.toString('base64url'));
      const createdBeforeRevocation=await control.query('SELECT * FROM public.platform_company_create($1,$2,$3)',[inFlight.assertion,inFlight.signature,payload]);
      createdTenants.push(createdBeforeRevocation.rows[0].tenant_id);
      await admin.query('BEGIN');
      try {
        await admin.query("SET LOCAL lock_timeout='250ms'");
        await assert.rejects(admin.query('UPDATE public.platform_administrator SET enabled=false WHERE user_id=$1',[id]),error=>error.code==='55P03');
      } finally { await admin.query('ROLLBACK'); }
      await control.query('COMMIT');
    } catch (error) { await control.query('ROLLBACK'); throw error; }
    await admin.query('UPDATE public.platform_administrator SET enabled=false WHERE user_id=$1',[id]);
    const revoked=createCompanyWriteProof(context,payload,randomUUID(),keyId,secret.toString('base64url'));
    await assert.rejects(control.query('SELECT * FROM public.platform_company_create($1,$2,$3)',[revoked.assertion,revoked.signature,payload]),error=>error.code==='42501');
    await admin.query('UPDATE public.platform_administrator SET enabled=true WHERE user_id=$1',[id]);
    await admin.query('INSERT INTO public.platform_role (id,name) VALUES ($1,$2)',[limitedRole,`Criador ${limitedRole}`]);
    await admin.query('INSERT INTO public.platform_role_permission (role_id,permission_code) VALUES ($1,$2)',[limitedRole,'platform.companies.create']);
    await admin.query('DELETE FROM public.platform_administrator_role WHERE user_id=$1 AND role_id=$2',[id,'platform_admin']);
    await admin.query('INSERT INTO public.platform_administrator_role (user_id,role_id) VALUES ($1,$2)',[id,limitedRole]);
    assert.equal((await user.call('/api/platform/verify-mfa',{code:totp(setup.totpURI)})).status,200);
    assert.equal((await user.call('/api/platform/companies')).status,403);
    assert.equal((await user.call(detailPath)).status,403);
    assert.equal((await user.call(detailPath,{version:2,data:changed},{'idempotency-key':randomUUID()},'PATCH')).status,403);
    assert.equal((await user.call(retryPath,{}, {'idempotency-key':randomUUID()})).status,403);
    assert.equal((await user.call(`/api/platform/company-attempts/update/${randomUUID()}`,{action:'status'})).status,403);
    assert.equal((await user.call('/api/platform/ecosystems')).status,403);
    const companyOptions=await user.call('/api/platform/company-options'); assert.equal(companyOptions.status,200);
    const optionData=await companyOptions.json();
    assert.ok(optionData.ecosystems.some(item=>item.id==='food' && item.segments.some(segment=>segment.name==='Pizzarias')));
    assert.ok(optionData.ecosystems.every(item=>Object.keys(item).sort().join(',')==='id,name,segments'));
    const createOnly=await user.call('/api/platform/companies',{...body,name:companyName+' perfil restrito',document:''},{'idempotency-key':randomUUID()});
    assert.equal(createOnly.status,201); createdTenants.push((await createOnly.json()).tenantId);
    await admin.query('DELETE FROM public.platform_administrator_role WHERE user_id=$1 AND role_id=$2',[id,limitedRole]);
    await admin.query('INSERT INTO public.platform_administrator_role (user_id,role_id) VALUES ($1,$2)',[id,'commercial_admin']);
    assert.equal((await user.call('/api/platform/verify-mfa',{code:totp(setup.totpURI)})).status,200);
    assert.equal((await user.call('/api/platform/companies')).status,200);
    assert.equal((await user.call('/api/platform/plans')).status,200);
    assert.equal((await user.call('/api/platform/contracts')).status,200);
    assert.equal((await user.call('/api/platform/contracts',manualContract,{'idempotency-key':randomUUID()})).status,403);
    assert.equal((await user.call('/api/platform/plans',planInput,{'idempotency-key':randomUUID()})).status,403);
    assert.equal((await user.call(detailPath)).status,403);
    assert.equal((await user.call(`/api/platform/company-attempts/create/${randomUUID()}`,{action:'status'})).status,403);
  } finally {
    child?.kill();
    const outstanding=await admin.query('SELECT tenant_id FROM public.platform_company_request WHERE actor_user_id=$1 AND tenant_id IS NOT NULL',[id]).catch(()=>({rows:[]}));
    createdTenants.push(...outstanding.rows.map(row=>row.tenant_id));
    await admin.query('DELETE FROM public.platform_contract_audit WHERE actor_user_id=$1',[id]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_contract_mutation WHERE actor_user_id=$1',[id]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_company_contract WHERE tenant_id=ANY($1::uuid[])',[createdTenants]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_plan_audit WHERE actor_user_id=$1',[id]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_plan_mutation WHERE actor_user_id=$1',[id]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_plan WHERE id=ANY($1::uuid[])',[createdPlans]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_operations_audit WHERE actor_user_id=$1',[id]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_company_write_audit WHERE actor_user_id=$1',[id]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_company_detail_audit WHERE actor_user_id=$1',[id]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_company_request WHERE actor_user_id=$1',[id]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_company_update_request WHERE actor_user_id=$1',[id]).catch(()=>{});
    await admin.query('DELETE FROM public.tenant WHERE id=ANY($1::uuid[])',[createdTenants]).catch(()=>{});
    await identityPool.query('DELETE FROM public."user" WHERE id=$1',[id]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_role_permission WHERE role_id=$1',[limitedRole]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_role WHERE id=$1',[limitedRole]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_access_audit WHERE subject_user_id=$1 OR role_id=$2',[id,limitedRole]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_company_access_audit WHERE actor_user_id=$1',[id]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_write_nonce WHERE key_id=$1',[keyId]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_write_key WHERE id=$1',[keyId]).catch(()=>{});
    await runtime.end(); await admin.end(); await control.end();
  }
});
