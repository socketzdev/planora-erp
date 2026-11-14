import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';
import {planSkills} from '../../dist/ai/skills.js';
import {readFoodAIContext} from '../../dist/ai/context.js';

const identityPool=new pg.Pool({connectionString:process.env.TEST_IDENTITY_DATABASE_URL,max:3});
test.after(async()=>{await identityPool.end();});

const runtimeUrl = process.env.TEST_DATABASE_URL;
const migrationUrl = process.env.TEST_MIGRATION_DATABASE_URL;
for (const [value, user] of [[runtimeUrl, 'planora_runtime'], [migrationUrl, 'planora_migration']]) {
  const url = new URL(value);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.pathname !== '/planora_test' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username !== user || url.search || url.hash) throw new Error('Teste exige banco local isolado planora_test.');
}

test('mesas Food exigem sessão, empresa Food autorizada e permissão para cadastro', async () => {
  const owner = new pg.Client({ connectionString: migrationUrl });
  const runtime = new pg.Pool({ connectionString: runtimeUrl, max: 1 });
  const manager = randomUUID(), reader = randomUUID(), outsider = randomUUID();
  const tenantA = randomUUID(), tenantB = randomUUID();
  const companyA = randomUUID(), companyBeauty = randomUUID(), companyB = randomUUID();
  const branchA = randomUUID(), branchA2 = randomUUID(), branchHidden = randomUUID(), branchB = randomUUID();
  const password = 'Teste-seguro-35917';
  const origin = 'http://127.0.0.1:5173';
  const testIp = `127.${[...randomBytes(3)].join('.')}`;
  const env = { ...process.env, PORT: '19892', DATABASE_URL: runtimeUrl, BETTER_AUTH_URL: 'http://127.0.0.1:19892', WEB_ORIGIN: origin, PLANORA_TRUSTED_PROXY_IP: '127.0.0.1', BETTER_AUTH_SECRET: 'test-only-secret-at-least-thirty-two-characters' };
  delete env.SMTP_HOST; delete env.GOOGLE_CLIENT_ID; delete env.GOOGLE_CLIENT_SECRET; delete env.GEMINI_API_KEY;
  const child = spawn(process.execPath, ['dist/main.js'], { env, stdio: 'ignore' });
  const endpoint = (tenant, company, branch) => `/api/tenant-contexts/${tenant}/companies/${company}/branches/${branch}/food/tables`;
  const call = (path, { body, cookie, key, requestOrigin = origin, method = body === undefined ? 'GET' : 'POST' } = {}) => fetch(`http://127.0.0.1:19892${path}`, { method, headers: { origin: requestOrigin, 'x-planora-client-ip': testIp, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(cookie ? { cookie } : {}), ...(key ? { 'idempotency-key': key } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  await owner.connect();
  try {
    for (let i = 0; i < 80; i++) { if (child.exitCode !== null) throw new Error('API não iniciou'); try { await call('/health'); break; } catch { await delay(100); } }
    assert.equal((await call(endpoint(tenantA, companyA, branchA))).status, 401);

    const hash = await hashPassword(password);
    for (const id of [manager, reader, outsider]) {
      await identityPool.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)', [id, 'Conta de teste', `${id}@example.test`]);
      await identityPool.query('INSERT INTO public.account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())', [randomUUID(), id, 'credential', id, hash]);
    }
    await owner.query('INSERT INTO public.tenant (id,name) VALUES ($1,$2),($3,$4)', [tenantA, 'Tenant A', tenantB, 'Tenant B']);
    await owner.query('INSERT INTO public.company (tenant_id,id,name) VALUES ($1,$2,$3),($1,$4,$5),($6,$7,$8)', [tenantA, companyA, 'Pizzaria A', companyBeauty, 'Salão A', tenantB, companyB, 'Pizzaria B']);
    await owner.query('INSERT INTO public.tenant_membership (tenant_id,user_id) VALUES ($1,$2),($1,$3),($4,$5)', [tenantA, manager, reader, tenantB, outsider]);
    await owner.query('INSERT INTO public.membership_company_scope (tenant_id,user_id,company_id) VALUES ($1,$2,$3),($1,$4,$3),($1,$2,$5),($6,$7,$8)', [tenantA, manager, companyA, reader, companyBeauty, tenantB, outsider, companyB]);
    await owner.query('INSERT INTO public.branch (tenant_id,company_id,id,name) VALUES ($1,$2,$3,$4),($1,$2,$5,$6),($1,$2,$7,$8),($9,$10,$11,$12)', [tenantA, companyA, branchA, 'Unidade A', branchA2, 'Unidade A2', branchHidden, 'Unidade sem escopo', tenantB, companyB, branchB, 'Unidade B']);
    await owner.query('INSERT INTO public.membership_branch_scope (tenant_id,user_id,company_id,branch_id) VALUES ($1,$2,$3,$4),($1,$5,$3,$4),($1,$2,$3,$6),($7,$8,$9,$10)', [tenantA, manager, companyA, branchA, reader, branchA2, tenantB, outsider, companyB, branchB]);
    await owner.query(`INSERT INTO public.company_profile (tenant_id,company_id,email,country,timezone,currency,locale,ecosystem_id,segment_name)
      VALUES ($1,$2,'a@example.test','BR','America/Fortaleza','BRL','pt-BR','food','Pizzarias'),($1,$3,'b@example.test','BR','America/Fortaleza','BRL','pt-BR','beauty','Barbearias'),($4,$5,'c@example.test','BR','America/Fortaleza','BRL','pt-BR','food','Pizzarias')`, [tenantA, companyA, companyBeauty, tenantB, companyB]);
    await owner.query("INSERT INTO public.food_table_permission (tenant_id,company_id,branch_id,user_id,permission) VALUES ($1,$2,$3,$4,'manage'),($1,$2,$5,$4,'manage')", [tenantA, companyA, branchA, manager, branchA2]);
    const login = async id => { const response = await call('/api/auth/sign-in/email', { body: { email: `${id}@example.test`, password } }); assert.equal(response.status, 200); return response.headers.get('set-cookie').split(';')[0]; };
    const managerCookie = await login(manager), readerCookie = await login(reader), outsiderCookie = await login(outsider);
    // Autenticação, origem, consentimento e papel antes do status da chave.
    const aiUrl=`/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/ai/chat`;
    const aiBody={message:'Quais mesas precisam de atenção?',history:[],consent:true};
    assert.equal((await call(aiUrl,{body:aiBody})).status,401);
    assert.equal((await call(aiUrl,{body:aiBody,cookie:managerCookie,requestOrigin:'https://evil.example'})).status,403);
    assert.equal((await call(aiUrl,{body:{message:'Oi',history:[]},cookie:managerCookie})).status,400);
    assert.equal((await call(aiUrl,{body:aiBody,cookie:readerCookie})).status,403);
    assert.equal((await call(aiUrl,{body:aiBody,cookie:managerCookie})).status,503);
    assert.equal((await call(aiUrl,{body:{...aiBody,message:'pessoa@example.com'},cookie:managerCookie})).status,422);
    const secretError=await call(aiUrl,{body:{...aiBody,history:[{role:'user',text:'senha: supersecreta'}]},cookie:managerCookie});
    assert.equal(secretError.status,422);
    assert.equal((await secretError.json()).code,'AI_SENSITIVE_INPUT');
    assert.equal((await call(aiUrl,{body:aiBody,cookie:managerCookie})).headers.get('cache-control'),'no-store');
    assert.equal((await call(`/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchHidden}/food/ai/chat`,{body:aiBody,cookie:managerCookie})).status,404);

    const contexts = await (await call(`/api/tenant-contexts/${tenantA}`, { cookie: managerCookie })).json();
    assert.equal(contexts.companies.find(company => company.id === companyA).isFood, true);
    assert.equal(contexts.companies.find(company => company.id === companyBeauty).isFood, false);
    const path = endpoint(tenantA, companyA, branchA), payload = { name: 'Mesa 01', area: 'Salão', capacity: 4 }, key = randomUUID();
    assert.equal((await call(path, { cookie: managerCookie, body: payload, key, requestOrigin: 'https://example.test' })).status, 403);
    assert.equal((await call(path, { cookie: readerCookie, body: payload, key })).status, 403);
    assert.equal((await call(endpoint(tenantB, companyB, branchB), { cookie: managerCookie })).status, 404);
    assert.equal((await call(endpoint(tenantA, companyA, branchHidden), { cookie: managerCookie })).status, 404);
    assert.equal((await call(endpoint(tenantA, companyBeauty, branchA), { cookie: managerCookie })).status, 404);
    const empty = await (await call(path, { cookie: readerCookie })).json();
    assert.deepEqual(empty.tables, []); assert.equal(empty.canManage, false);
    assert.equal((await call(path, { cookie: managerCookie, body: { ...payload, capacity: 0 }, key: randomUUID() })).status, 400);
    assert.equal((await call(path, { cookie: managerCookie, body: { ...payload, price: 1 }, key: randomUUID() })).status, 400);
    const created = await call(path, { cookie: managerCookie, body: payload, key });
    assert.equal(created.status, 201); const first = await created.json();
    const replay = await call(path, { cookie: managerCookie, body: payload, key });
    assert.equal(replay.status, 200); assert.equal((await replay.json()).table.id, first.table.id);
    assert.equal((await call(path, { cookie: managerCookie, body: { ...payload, name: 'Mesa 02' }, key })).status, 409);
    assert.equal((await call(path, { cookie: managerCookie, body: { ...payload, name: 'mesa 01' }, key: randomUUID() })).status, 409);
    const secondKey = randomUUID();
    const simultaneous = await Promise.all([call(path, { cookie: managerCookie, body: { ...payload, name: 'Mesa 02' }, key: secondKey }), call(path, { cookie: managerCookie, body: { ...payload, name: 'Mesa 02' }, key: secondKey })]);
    assert.deepEqual(simultaneous.map(response => response.status).sort(), [200, 201]);
    assert.equal((await simultaneous[0].json()).table.id, (await simultaneous[1].json()).table.id);
    const listed = await (await call(path, { cookie: managerCookie })).json();
    assert.equal(listed.canManage, true); assert.equal(listed.tables.length, 2);
    // Leitura seletiva: perguntas de mesas nunca carregam dados de caixa/estoque,
    // e RLS bloqueia a empresa/unidade sem escopo.
    const aiRead=await runtime.connect();
    try{
      await aiRead.query('BEGIN');
      await aiRead.query("SELECT set_config('planora.user_id',$1,true),set_config('planora.tenant_id',$2,true)",[manager,tenantA]);
      const plan=planSkills('Quais mesas estão ocupadas?','food','manager');
      const result=await readFoodAIContext(aiRead,{tenantId:tenantA,companyId:companyA,branchId:branchA},'manager',plan);
      assert.equal(result.snapshot.tables.sample.length,2);
      assert.equal('finance' in result.snapshot,false);
      assert.equal('products' in result.snapshot,false);
      assert.equal('stock' in result.snapshot,false);
      assert.equal(result.evidence.length,1);
      // Executar a nova window query de estoque contra PostgreSQL real com RLS ativo.
      const stockPlan=planSkills('Estoque mínimo','food','manager');
      const stockResult=await readFoodAIContext(aiRead,
        {tenantId:tenantA,companyId:companyA,branchId:branchA},'manager',stockPlan);
      assert.equal(Number.isSafeInteger(stockResult.snapshot.stock.lowStockTotal),true);
      assert.ok(stockResult.snapshot.stock.lowStockSample.length<=15);
      assert.equal(stockResult.snapshot.stock.lowStockSample.some(item=>'totalLow'in item),false);
      await assert.rejects(
        readFoodAIContext(aiRead,{tenantId:tenantB,companyId:companyB,branchId:branchB},'manager',plan),
        error=>error.code==='NOT_FOUND'
      );
      await aiRead.query('ROLLBACK');
    }finally{await aiRead.query('ROLLBACK');aiRead.release();}

    assert.deepEqual((await (await call(endpoint(tenantB, companyB, branchB), { cookie: outsiderCookie })).json()).tables, []);
    assert.equal((await call(endpoint(tenantA, companyA, branchA2), { cookie: managerCookie, body: payload, key: randomUUID() })).status, 201);
    assert.equal((await (await call(endpoint(tenantA, companyA, branchA2), { cookie: managerCookie })).json()).tables.length, 1);
    const readerDb = await runtime.connect();
    try {
      await readerDb.query('BEGIN');
      await readerDb.query("SELECT set_config('planora.user_id',$1,true),set_config('planora.tenant_id',$2,true)", [reader, tenantA]);
      assert.deepEqual(new Set((await readerDb.query('SELECT branch_id FROM public.food_table')).rows.map(row => row.branch_id)), new Set([branchA]));
      await readerDb.query('ROLLBACK');
    } finally { readerDb.release(); }
    assert.equal((await runtime.query("SELECT to_regprocedure('public.food_lock_table_manage(uuid,uuid,uuid)') IS NOT NULL AS present")).rows[0].present, true);
    const db = await runtime.connect();
    try {
      await db.query('BEGIN');
      await db.query("SELECT set_config('planora.user_id',$1,true),set_config('planora.tenant_id',$2,true)", [manager, tenantA]);
      assert.equal((await db.query('SELECT public.food_lock_table_manage($1,$2,$3) AS allowed', [tenantA, companyA, branchA])).rows[0].allowed, true);
      await owner.query('BEGIN'); await owner.query("SET LOCAL lock_timeout='250ms'");
      await assert.rejects(owner.query('DELETE FROM public.food_table_permission WHERE tenant_id=$1 AND company_id=$2 AND user_id=$3', [tenantA, companyA, manager]), error => error.code === '55P03');
      await owner.query('ROLLBACK');
      await owner.query('BEGIN'); await owner.query("SET LOCAL lock_timeout='250ms'");
      await assert.rejects(owner.query('DELETE FROM public.membership_branch_scope WHERE tenant_id=$1 AND branch_id=$2 AND user_id=$3', [tenantA, branchA, manager]), error => error.code === '55P03');
      await owner.query('ROLLBACK');
      await db.query('COMMIT');
    } finally { await owner.query('ROLLBACK'); await db.query('ROLLBACK'); db.release(); }
    // O controle de custo persiste no PostgreSQL e recusa o 9º pedido.
    const aiDb=await runtime.connect();
    try {
      await aiDb.query('BEGIN');
      await aiDb.query("SELECT set_config('planora.user_id',$1,true),set_config('planora.tenant_id',$2,true)",[manager,tenantA]);
      for(let n=0;n<8;n++){
        const quota=await aiDb.query('SELECT public.food_ai_admit($1,$2,$3) AS remaining',[tenantA,companyA,branchA]);
        assert.equal(quota.rows[0].remaining,39-n);
      }
      await aiDb.query('COMMIT');
      await aiDb.query('BEGIN');
      await aiDb.query("SELECT set_config('planora.user_id',$1,true),set_config('planora.tenant_id',$2,true)",[manager,tenantA]);
      await assert.rejects(aiDb.query('SELECT public.food_ai_admit($1,$2,$3)',[tenantA,companyA,branchA]),
        error=>error.code==='P7001');
      await aiDb.query('ROLLBACK');
      await aiDb.query('BEGIN');
      await aiDb.query("SELECT set_config('planora.user_id',$1,true),set_config('planora.tenant_id',$2,true)",[reader,tenantA]);
      await assert.rejects(aiDb.query('SELECT public.food_ai_admit($1,$2,$3)',[tenantA,companyA,branchA]),
        error=>error.code==='42501');
      await aiDb.query('ROLLBACK');
      await assert.rejects(aiDb.query('SELECT * FROM public.food_ai_usage'),
        error=>error.code==='42501');
    } finally {await aiDb.query('ROLLBACK');aiDb.release();}
    const quotaRows=await owner.query("SELECT calls FROM public.food_ai_usage WHERE tenant_id=$1 AND company_id=$2 AND actor=$3 AND window_kind='10m'",[tenantA,companyA,manager]);
    assert.equal(quotaRows.rows[0].calls,8);
    await owner.query("UPDATE public.tenant_membership SET status='suspended' WHERE tenant_id=$1 AND user_id=$2", [tenantA, manager]);
    assert.equal((await call(path, { cookie: managerCookie })).status, 404);
    assert.equal((await runtime.query('SELECT id FROM public.food_table')).rowCount, 0);
  } finally {
    child.kill();
    await owner.query('DELETE FROM public.tenant WHERE id = ANY($1::uuid[])', [[tenantA, tenantB]]);
    await identityPool.query('DELETE FROM public."user" WHERE id = ANY($1::text[])', [[manager, reader, outsider]]);
    await runtime.end(); await owner.end();
  }
});
