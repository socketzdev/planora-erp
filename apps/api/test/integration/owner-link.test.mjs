import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';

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
function browser(baseUrl) {
  const cookies = new Map(); let actor = '';
  return { setActor(value) { actor=value; }, async call(path, body, headers = {}, method) {
    const response = await fetch(`${baseUrl}${path}`, { method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: { origin:'http://127.0.0.1:5173', 'content-type':'application/json', cookie:[...cookies].map(([key,value])=>`${key}=${value}`).join('; '), ...(actor ? {'x-planora-actor':actor} : {}), ...headers },
      ...(body === undefined ? {} : {body:JSON.stringify(body)}) });
    for (const header of response.headers.getSetCookie()) { const pair=header.split(';')[0]; const index=pair.indexOf('='); if (!pair.slice(index+1) || /max-age=0(?:;|$)/i.test(header)) cookies.delete(pair.slice(0,index)); else cookies.set(pair.slice(0,index),pair.slice(index+1)); }
    return response;
  } };
}
async function signIn(browser, email, password) {
  const attempt = await browser.call('/api/auth/sign-in/email', { email, password });
  if (attempt.status !== 429) return attempt.status;
  await delay(11_000);
  return (await browser.call('/api/auth/sign-in/email', { email, password })).status;
}

function cnpj() {
  const digits = [...randomBytes(8)].map(value => value % 10).concat([0,0,0,1]);
  const digit = (values, weights) => { const rest=values.reduce((sum,value,index)=>sum+value*weights[index],0)%11; return rest<2?0:11-rest; };
  digits.push(digit(digits,[5,4,3,2,9,8,7,6,5,4,3,2]));
  digits.push(digit(digits,[6,5,4,3,2,9,8,7,6,5,4,3,2]));
  return digits.join('');
}

test('indicação de responsável exige aceite da pessoa e libera a etapa owner sem ativar a empresa', async () => {
  const runtime = new pg.Client({connectionString:urls[0]}); const admin = new pg.Client({connectionString:urls[1]}); const control = new pg.Client({connectionString:urls[2]});
  await runtime.connect(); await admin.connect(); await control.connect();
  const operatorId=randomUUID(), designatedId=randomUUID(), outsiderId=randomUUID(), keyId=randomUUID();
  const secret=randomBytes(32), operatorEmail=`operador-${operatorId}@example.test`, designatedEmail=`responsavel-${designatedId}@example.test`, outsiderEmail=`outra-${outsiderId}@example.test`;
  const password='Teste-seguro-481516'; const companyName=`Teste vínculo ${operatorId}`; const document=cnpj(); const createdTenants=[];
  const env={...process.env, PORT:'19897', DATABASE_URL:urls[0], PLATFORM_CONTROL_DATABASE_URL:urls[2], PLATFORM_WRITE_KEY_ID:keyId,
    PLATFORM_WRITE_SECRET:secret.toString('base64url'), BETTER_AUTH_URL:'http://127.0.0.1:19897', WEB_ORIGIN:'http://127.0.0.1:5173',
    BETTER_AUTH_SECRET:'test-only-secret-at-least-thirty-two-characters', PLATFORM_MFA_SECRET:'different-test-only-platform-secret-at-least-32-bytes'};
  delete env.SMTP_HOST; delete env.GOOGLE_CLIENT_ID; delete env.GOOGLE_CLIENT_SECRET;
  const baseUrl='http://127.0.0.1:19897';
  const operator=browser(baseUrl); operator.setActor(operatorId); const designated=browser(baseUrl); const outsider=browser(baseUrl);
  const operatorBody={name:companyName,legalName:'Empresa de Teste Ltda',document,email:'empresa@example.test',phone:'(11) 99999-9999',whatsapp:'',website:'',
    stateRegistration:'',municipalRegistration:'',address:'',city:'São Paulo',state:'SP',postalCode:'01001-000',country:'BR',timezone:'America/Sao_Paulo',currency:'BRL',locale:'pt-BR',ecosystemId:'food',segmentName:'Pizzarias'};
  let child;
  try {
    await admin.query('INSERT INTO public.platform_write_key (id, secret) VALUES ($1,$2)',[keyId,secret]);
    await identityPool.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true),($4,$5,$6,true),($7,$8,$9,true)',[operatorId,'Operador Teste',operatorEmail,designatedId,'Responsável Teste',designatedEmail,outsiderId,'Outra Pessoa',outsiderEmail]);
    for (const userId of [operatorId, designatedId, outsiderId]) {
      await identityPool.query('INSERT INTO public.account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())',[randomUUID(),userId,'credential',userId,await hashPassword(password)]);
    }
    await admin.query('INSERT INTO public.platform_administrator (user_id) VALUES ($1)',[operatorId]);
    await admin.query('INSERT INTO public.platform_administrator_role (user_id,role_id) VALUES ($1,$2)',[operatorId,'platform_admin']);
    child=spawn(process.execPath,['dist/main.js'],{env,stdio:'ignore'});
    for (let i=0;i<80;i++) { if (child.exitCode!==null) throw new Error('API não iniciou'); try { await operator.call('/health'); break; } catch { await delay(100); } }
    assert.equal((await operator.call('/api/platform/companies',operatorBody,{'idempotency-key':randomUUID()})).status,401);
    assert.equal(await signIn(operator,operatorEmail,password),200);
    assert.equal(await signIn(designated,designatedEmail,password),200);
    assert.equal(await signIn(outsider,outsiderEmail,password),200);
    const setupResponse=await operator.call('/api/auth/two-factor/enable',{password,method:'totp'}); assert.equal(setupResponse.status,200);
    const setup=await setupResponse.json();
    assert.equal((await operator.call('/api/auth/two-factor/verify-totp',{code:totp(setup.totpURI)})).status,200);
    assert.equal((await operator.call('/api/platform/verify-mfa',{code:totp(setup.totpURI)})).status,200);
    const createdResponse=await operator.call('/api/platform/companies',operatorBody,{'idempotency-key':randomUUID()});
    if (createdResponse.status!==201) { const body=await createdResponse.text(); throw new Error(`cadastro recusado: ${createdResponse.status} ${body}`); }
    assert.equal(createdResponse.status,201);
    const created=await createdResponse.json(); createdTenants.push(created.tenantId);
    // New Food companies now have a Matriz branch ready without an extra
    // administrative step; owner acceptance must grant that single unit.
    const initialBranches=await admin.query('SELECT name FROM public.branch WHERE tenant_id=$1 AND company_id=$2',
      [created.tenantId,created.companyId]);
    assert.deepEqual(initialBranches.rows,[{name:'Matriz'}]);
    await admin.query("UPDATE public.platform_provision_job SET state='blocked',blocked_reason='OWNER_AND_PLAN_REQUIRED' WHERE tenant_id=$1",[created.tenantId]);
    const detailPath=`/api/platform/companies/${created.tenantId}/${created.companyId}`;
    const ownerPath=`${detailPath}/owner-link`;
    const linkKey=randomUUID();
    // Pessoa sem conta no sistema não pode ser indicada.
    assert.equal((await operator.call(ownerPath,{email:`desconhecido-${operatorId}@example.test`},{'idempotency-key':randomUUID()})).status,404);
    // Indicar o responsável sem permissão de plataforma é recusado.
    assert.equal((await designated.call(ownerPath,{email:designatedEmail},{'idempotency-key':randomUUID()})).status,403);
    // Indicação válida, idempotente e sem duplicidade.
    assert.equal((await operator.call(ownerPath,{email:designatedEmail},{'idempotency-key':linkKey})).status,201);
    const replay=await operator.call(ownerPath,{email:designatedEmail},{'idempotency-key':linkKey});
    assert.equal(replay.status,200); assert.equal((await replay.json()).replayed,true);
    assert.equal((await operator.call(ownerPath,{email:designatedEmail},{'idempotency-key':randomUUID()})).status,409);
    const pendingDetail=await (await operator.call(detailPath)).json();
    assert.equal(pendingDetail.company.ownerLink.state,'pending'); assert.equal(pendingDetail.company.ownerLink.email,designatedEmail);
    // A lista do responsável mostra apenas os próprios vínculos pendentes.
    const mine=await (await designated.call('/api/owner-links')).json();
    assert.equal(mine.links.length,1); assert.equal(mine.links[0].companyName,companyName);
    assert.deepEqual((await (await outsider.call('/api/owner-links')).json()).links,[]);
    const linkId=mine.links[0].id;
    // Quem não foi indicado não consegue aceitar nem recusar.
    assert.equal((await outsider.call(`/api/owner-links/${linkId}/accept`,{})).status,409);
    assert.equal((await outsider.call(`/api/owner-links/${linkId}/refuse`,{})).status,409);
    // Aceite: cria vínculo, escopos e conclui a etapa owner; a empresa continua pendente.
    assert.equal((await designated.call(`/api/owner-links/${linkId}/accept`,{})).status,200);
    assert.deepEqual({state:(await (await operator.call(detailPath)).json()).company.ownerLink.state},{state:'accepted'});
    const afterAccept=await (await operator.call(detailPath)).json();
    assert.deepEqual(afterAccept.company.provisioning.steps.map(step=>step.state),['waiting','completed','waiting','waiting']);
    assert.equal(afterAccept.company.provisioning.blockedReason,'PLAN_REQUIRED');
    assert.equal(afterAccept.company.tenantStatus,'pending');
    const scopeCompany=await admin.query('SELECT count(*)::integer AS n FROM public.membership_company_scope WHERE tenant_id=$1 AND user_id=$2',[created.tenantId,designatedId]);
    const scopeBranch=await admin.query('SELECT count(*)::integer AS n FROM public.membership_branch_scope WHERE tenant_id=$1 AND user_id=$2',[created.tenantId,designatedId]);
    const membership=await admin.query('SELECT status FROM public.tenant_membership WHERE tenant_id=$1 AND user_id=$2',[created.tenantId,designatedId]);
    assert.deepEqual([scopeCompany.rows[0].n,scopeBranch.rows[0].n,membership.rows[0].status],[1,1,'active']);
    const events=await admin.query("SELECT event,actor_user_id FROM public.platform_provision_event WHERE event='owner_linked' AND actor_user_id=$1",[designatedId]);
    assert.equal(events.rowCount,1);
    // Aceite repetido é idempotente.
    assert.equal((await designated.call(`/api/owner-links/${linkId}/accept`,{})).status,200);
    assert.deepEqual((await (await designated.call('/api/owner-links')).json()).links,[]);
    // Revogação encerra os escopos e devolve a etapa owner para aguardando.
    assert.equal((await operator.call(`${ownerPath}/revoke`,{},{'idempotency-key':randomUUID()})).status,200);
    const afterRevoke=await (await operator.call(detailPath)).json();
    assert.equal(afterRevoke.company.ownerLink.state,'revoked');
    assert.deepEqual(afterRevoke.company.provisioning.steps.map(step=>step.state),['waiting','waiting','waiting','waiting']);
    assert.equal(afterRevoke.company.provisioning.blockedReason,'OWNER_AND_PLAN_REQUIRED');
    assert.equal((await admin.query('SELECT count(*)::integer AS n FROM public.membership_branch_scope WHERE tenant_id=$1 AND user_id=$2',[created.tenantId,designatedId])).rows[0].n,0);
    assert.equal((await admin.query('SELECT count(*)::integer AS n FROM public.membership_company_scope WHERE tenant_id=$1 AND user_id=$2',[created.tenantId,designatedId])).rows[0].n,0);
    assert.equal((await operator.call(`${ownerPath}/revoke`,{},{'idempotency-key':randomUUID()})).status,404);
    // Após revogar, uma nova indicação é aceita.
    assert.equal((await operator.call(ownerPath,{email:designatedEmail},{'idempotency-key':randomUUID()})).status,201);
  } finally {
    child?.kill();
    await admin.query('DELETE FROM public.tenant WHERE id=ANY($1::uuid[])',[createdTenants]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_owner_mutation WHERE actor_user_id=$1 OR idempotency_key IN (SELECT request_key FROM public.platform_owner_link WHERE created_by=$1 OR user_id=$2)',[operatorId,designatedId]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_owner_link WHERE created_by=$1 OR user_id=$2',[operatorId,designatedId]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_owner_audit WHERE actor_user_id=ANY($1::text[])',[[operatorId,designatedId]]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_company_write_audit WHERE actor_user_id=$1',[operatorId]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_write_nonce WHERE key_id=$1',[keyId]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_write_key WHERE id=$1',[keyId]).catch(()=>{});
    await identityPool.query('DELETE FROM public."user" WHERE id=ANY($1::text[])',[[operatorId,designatedId,outsiderId]]).catch(()=>{});
    await runtime.end(); await admin.end(); await control.end();
  }
});

test('recusa do responsável e expiração do prazo impedem o vínculo', async () => {
  const runtime = new pg.Client({connectionString:urls[0]}); const admin = new pg.Client({connectionString:urls[1]}); const control = new pg.Client({connectionString:urls[2]});
  await runtime.connect(); await admin.connect(); await control.connect();
  const operatorId=randomUUID(), designatedId=randomUUID(), keyId=randomUUID();
  const secret=randomBytes(32), operatorEmail=`operador2-${operatorId}@example.test`, designatedEmail=`responsavel2-${designatedId}@example.test`;
  const password='Teste-seguro-481516'; const document=cnpj(); const createdTenants=[];
  const env={...process.env, PORT:'19898', DATABASE_URL:urls[0], PLATFORM_CONTROL_DATABASE_URL:urls[2], PLATFORM_WRITE_KEY_ID:keyId,
    PLATFORM_WRITE_SECRET:secret.toString('base64url'), BETTER_AUTH_URL:'http://127.0.0.1:19898', WEB_ORIGIN:'http://127.0.0.1:5173',
    BETTER_AUTH_SECRET:'test-only-secret-at-least-thirty-two-characters', PLATFORM_MFA_SECRET:'different-test-only-platform-secret-at-least-32-bytes'};
  delete env.SMTP_HOST; delete env.GOOGLE_CLIENT_ID; delete env.GOOGLE_CLIENT_SECRET;
  const baseUrl='http://127.0.0.1:19898';
  const operator=browser(baseUrl); operator.setActor(operatorId); const designated=browser(baseUrl);
  const operatorBody={name:`Teste recusa ${operatorId}`,legalName:'Empresa de Teste Ltda',document,email:'empresa2@example.test',phone:'(11) 99999-9999',whatsapp:'',website:'',
    stateRegistration:'',municipalRegistration:'',address:'',city:'São Paulo',state:'SP',postalCode:'01001-000',country:'BR',timezone:'America/Sao_Paulo',currency:'BRL',locale:'pt-BR',ecosystemId:'food',segmentName:'Pizzarias'};
  let child;
  try {
    await admin.query('INSERT INTO public.platform_write_key (id, secret) VALUES ($1,$2)',[keyId,secret]);
    await identityPool.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true),($4,$5,$6,true)',[operatorId,'Operador Teste',operatorEmail,designatedId,'Responsável Teste',designatedEmail]);
    for (const userId of [operatorId, designatedId]) {
      await identityPool.query('INSERT INTO public.account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())',[randomUUID(),userId,'credential',userId,await hashPassword(password)]);
    }
    await admin.query('INSERT INTO public.platform_administrator (user_id) VALUES ($1)',[operatorId]);
    await admin.query('INSERT INTO public.platform_administrator_role (user_id,role_id) VALUES ($1,$2)',[operatorId,'platform_admin']);
    child=spawn(process.execPath,['dist/main.js'],{env,stdio:'ignore'});
    for (let i=0;i<80;i++) { if (child.exitCode!==null) throw new Error('API não iniciou'); try { await operator.call('/health'); break; } catch { await delay(100); } }
    assert.equal(await signIn(operator,operatorEmail,password),200);
    assert.equal(await signIn(designated,designatedEmail,password),200);
    const setupResponse=await operator.call('/api/auth/two-factor/enable',{password,method:'totp'}); assert.equal(setupResponse.status,200);
    const setup=await setupResponse.json();
    assert.equal((await operator.call('/api/auth/two-factor/verify-totp',{code:totp(setup.totpURI)})).status,200);
    assert.equal((await operator.call('/api/platform/verify-mfa',{code:totp(setup.totpURI)})).status,200);
    const createdResponse=await operator.call('/api/platform/companies',operatorBody,{'idempotency-key':randomUUID()});
    assert.equal(createdResponse.status,201); const created=await createdResponse.json(); createdTenants.push(created.tenantId);
    const detailPath=`/api/platform/companies/${created.tenantId}/${created.companyId}`;
    const ownerPath=`${detailPath}/owner-link`;
    assert.equal((await operator.call(ownerPath,{email:designatedEmail},{'idempotency-key':randomUUID()})).status,201);
    const mine=await (await designated.call('/api/owner-links')).json();
    assert.equal(mine.links.length,1); const linkId=mine.links[0].id;
    // Recusa: vínculo some da lista e não pode mais ser aceito.
    assert.equal((await designated.call(`/api/owner-links/${linkId}/refuse`,{})).status,200);
    assert.deepEqual((await (await designated.call('/api/owner-links')).json()).links,[]);
    assert.equal((await designated.call(`/api/owner-links/${linkId}/accept`,{})).status,409);
    assert.equal((await (await operator.call(detailPath)).json()).company.ownerLink.state,'refused');
    // Nova indicação após a recusa é permitida; a expiração impede o aceite.
    assert.equal((await operator.call(ownerPath,{email:designatedEmail},{'idempotency-key':randomUUID()})).status,201);
    const mine2=await (await designated.call('/api/owner-links')).json();
    const expiredId=mine2.links[0].id;
    await admin.query("UPDATE public.platform_owner_link SET expires_at = clock_timestamp() - interval '1 day' WHERE id=$1",[expiredId]);
    assert.deepEqual((await (await designated.call('/api/owner-links')).json()).links,[]);
    assert.equal((await designated.call(`/api/owner-links/${expiredId}/accept`,{})).status,409);
    assert.equal((await (await operator.call(detailPath)).json()).company.ownerLink.state,'pending');
  } finally {
    child?.kill();
    await admin.query('DELETE FROM public.tenant WHERE id=ANY($1::uuid[])',[createdTenants]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_owner_mutation WHERE actor_user_id=$1',[operatorId]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_owner_link WHERE created_by=$1',[operatorId]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_owner_audit WHERE actor_user_id=ANY($1::text[])',[[operatorId,designatedId]]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_company_write_audit WHERE actor_user_id=$1',[operatorId]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_write_nonce WHERE key_id=$1',[keyId]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_write_key WHERE id=$1',[keyId]).catch(()=>{});
    await identityPool.query('DELETE FROM public."user" WHERE id=ANY($1::text[])',[[operatorId,designatedId]]).catch(()=>{});
    await runtime.end(); await admin.end(); await control.end();
  }
});
