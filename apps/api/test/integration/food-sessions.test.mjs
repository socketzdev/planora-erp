import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';

const identityPool=new pg.Pool({connectionString:process.env.TEST_IDENTITY_DATABASE_URL,max:3});
test.after(async()=>{await identityPool.end();});

const runtimeUrl = process.env.TEST_DATABASE_URL;
const migrationUrl = process.env.TEST_MIGRATION_DATABASE_URL;
for (const [value, user] of [[runtimeUrl, 'planora_runtime'], [migrationUrl, 'planora_migration']]) {
  const url = new URL(value);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.pathname !== '/planora_test' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username !== user || url.search || url.hash) throw new Error('Teste exige banco local isolado planora_test.');
}

test('atendimento de mesas: abrir, itens, cozinha, conta e estados', async () => {
  const owner = new pg.Client({ connectionString: migrationUrl });
  const runtime = new pg.Pool({ connectionString: runtimeUrl, max: 1 });
  const manager = randomUUID(), reader = randomUUID();
  const tenantA = randomUUID(), companyA = randomUUID(), branchA = randomUUID(), branchB = randomUUID();
  const product1 = randomUUID(), product2 = randomUUID(), tableId = randomUUID();
  const password = 'Teste-seguro-35917';
  const origin = 'http://127.0.0.1:5173';
  const testIp = `127.${[...randomBytes(3)].join('.')}`;
  const env = { ...process.env, PORT: '19899', DATABASE_URL: runtimeUrl, BETTER_AUTH_URL: 'http://127.0.0.1:19899', WEB_ORIGIN: origin, PLANORA_TRUSTED_PROXY_IP: '127.0.0.1', BETTER_AUTH_SECRET: 'test-only-secret-at-least-thirty-two-characters' };
  delete env.SMTP_HOST; delete env.GOOGLE_CLIENT_ID; delete env.GOOGLE_CLIENT_SECRET;
  const child = spawn(process.execPath, ['dist/main.js'], { env, stdio: 'ignore' });
  const endpoint = (suffix) => `/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/tables/${tableId}${suffix ?? ''}`;
  const call = (path, { body, cookie, key, requestOrigin = origin, method } = {}) => fetch(`http://127.0.0.1:19899${path}`, { method: method ?? (body === undefined ? 'GET' : 'POST'), headers: { origin: requestOrigin, 'x-planora-client-ip': testIp, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(cookie ? { cookie } : {}), ...(key ? { 'idempotency-key': key } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  let managerCookie = '', readerCookie = '';
  const login = async (email) => { const response = await call('/api/auth/sign-in/email', { body: { email, password } }); assert.equal(response.status, 200); return response.headers.get('set-cookie').split(';')[0]; };
  const cleanup = async () => {
    child.kill();
    await owner.query('DELETE FROM public.tenant WHERE id = $1', [tenantA]).catch(() => {});
    await identityPool.query('DELETE FROM public."user" WHERE id = ANY($1::text[])', [[manager, reader]]).catch(() => {});
    await runtime.end(); await owner.end();
  };
  try {
    await owner.connect();
    for (let i = 0; i < 80; i++) { if (child.exitCode !== null) throw new Error('API não iniciou'); try { await call('/health'); break; } catch { await delay(100); } }
    await identityPool.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true),($4,$5,$6,true)', [manager, 'Garçom Teste', `manager-${manager}@example.test`, reader, 'Leitor Teste', `reader-${reader}@example.test`]);
    const hash = await hashPassword(password);
    for (const [id] of [[manager], [reader]]) {
      await identityPool.query('INSERT INTO public.account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())', [randomUUID(), id, 'credential', id, hash]);
    }
    await owner.query('INSERT INTO public.tenant (id,name) VALUES ($1,$2)', [tenantA, 'Pizzaria Teste']);
    await owner.query('INSERT INTO public.company (tenant_id,id,name) VALUES ($1,$2,$3)', [tenantA, companyA, 'Pizzaria Teste']);
    await owner.query('INSERT INTO public.branch (tenant_id,company_id,id,name) VALUES ($1,$2,$3,$4),($1,$2,$5,$6)', [tenantA, companyA, branchA, 'Salão', branchB, 'Varanda']);
    await owner.query("INSERT INTO public.company_profile (tenant_id,company_id,email,country,timezone,currency,locale,ecosystem_id,segment_name) VALUES ($1,$2,'pizzaria@example.test','BR','America/Sao_Paulo','BRL','pt-BR','food','Pizzarias')", [tenantA, companyA]);
    await owner.query('INSERT INTO public.tenant_membership (tenant_id,user_id) VALUES ($1,$2),($1,$3)', [tenantA, manager, reader]);
    await owner.query('INSERT INTO public.membership_company_scope (tenant_id,user_id,company_id) VALUES ($1,$2,$3),($1,$4,$3)', [tenantA, manager, companyA, reader]);
    await owner.query('INSERT INTO public.membership_branch_scope (tenant_id,user_id,company_id,branch_id) VALUES ($1,$2,$3,$4),($1,$5,$3,$4)', [tenantA, manager, companyA, branchA, reader]);
    await owner.query("INSERT INTO public.food_table_permission (tenant_id,company_id,branch_id,user_id,permission) VALUES ($1,$2,$3,$4,'manage')", [tenantA, companyA, branchA, manager]);
    await owner.query("INSERT INTO public.food_product_permission (tenant_id,company_id,branch_id,user_id,permission) VALUES ($1,$2,$3,$4,'manage')", [tenantA, companyA, branchA, manager]);
    await owner.query('INSERT INTO public.food_table (tenant_id,company_id,branch_id,id,name,area,capacity,created_by,request_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [tenantA, companyA, branchA, tableId, 'Mesa 01', 'Salão', 4, manager, randomUUID()]);
    await owner.query('INSERT INTO public.food_product (tenant_id,company_id,branch_id,id,name,description,category,price_cents,created_by,request_key) VALUES ($1,$2,$3,$4,$7,$8,$6,$5,$9,$10),($1,$2,$3,$11,$14,$15,$13,$12,$9,$16)', [tenantA, companyA, branchA, product1, 6990, 'Pizzas', 'Pizza Calabresa', 'Grande · 8 fatias', manager, randomUUID(), product2, 1200, 'Bebidas', 'Refrigerante 2L', 'Lata 350 ml', randomUUID()]);
    managerCookie = await login(`manager-${manager}@example.test`);
    readerCookie = await login(`reader-${reader}@example.test`);
    // SSE é autenticado e isolado por filial. O evento é apenas invalidação sem PII.
    const eventsUrl='/api/tenant-contexts/'+tenantA+'/companies/'+companyA+
      '/branches/'+branchA+'/food/events';
    assert.equal((await call(eventsUrl)).status,401);
    assert.equal((await call(eventsUrl,{cookie:readerCookie})).status,403);
    assert.equal((await call(eventsUrl+'?bad=1',{cookie:managerCookie})).status,400);
    assert.equal((await call(eventsUrl,{cookie:managerCookie,requestOrigin:'https://evil.example'})).status,403);
    const invalidEvents=await fetch('http://127.0.0.1:19899'+eventsUrl,{headers:{
      origin,cookie:managerCookie,'last-event-id':'9223372036854775808',
      'x-planora-client-ip':testIp}});
    assert.equal(invalidEvents.status,400);
    const sseAbort=new AbortController();
    try{
      const stream=await fetch('http://127.0.0.1:19899'+eventsUrl,{
        signal:sseAbort.signal,headers:{origin,cookie:managerCookie,'x-planora-client-ip':testIp}
      });
      assert.equal(stream.status,200);
      assert.match(stream.headers.get('content-type')??'',/text\/event-stream/);
      const readerSse=stream.body.getReader();
      let frames='';
      const ready=await readerSse.read();
      frames+=new TextDecoder().decode(ready.value);
      assert.ok(frames.includes('event: ready'),'Abrir canal produz ready');
      const eventCreated=await call('/api/tenant-contexts/'+tenantA+'/companies/'+companyA+
        '/branches/'+branchA+'/food/tables',{body:{name:'Mesa Eventos',area:'Salao',capacity:2},
          cookie:managerCookie,key:randomUUID()});
      assert.equal(eventCreated.status,201);
      const readEvent=async()=>{
        for(let i=0;i<20;i++){
          const piece=await readerSse.read();
          if(piece.done)break;
          frames+=new TextDecoder().decode(piece.value);
          if(frames.includes('event: invalidate'))return true;
        }
        return false;
      };
      const observed=await Promise.race([readEvent(),
        delay(13000).then(()=>false)]);
      const eventRow=await owner.query('SELECT kind FROM public.food_branch_event WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 ORDER BY seq DESC LIMIT 1',
        [tenantA,companyA,branchA]);
      assert.equal(observed,true,'SSE '+JSON.stringify({frames,events:eventRow.rows}));
      assert.equal(eventRow.rows[0].kind,'table');
      assert.equal(frames.includes('Mesa Eventos'),false,'SSE nunca revela nome da mesa ou cliente');
      // O teste SSE usa uma mesa auxiliar; não contaminar os indicadores das demais verificações.
      const cleaned=await owner.query('DELETE FROM public.food_table WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND name=$4 RETURNING id',
        [tenantA,companyA,branchA,'Mesa Eventos']);
      assert.equal(cleaned.rowCount,1);
    }finally{sseAbort.abort();}

    // Limit one operator to six live channels to prevent pool starvation.
    await delay(150);
    const capControllers=Array.from({length:6},()=>new AbortController());
    try{
      const openedCaps=await Promise.all(capControllers.map(controller=>fetch('http://127.0.0.1:19899'+eventsUrl,{
        signal:controller.signal,headers:{origin,cookie:managerCookie,'x-planora-client-ip':testIp}
      })));
      assert.deepEqual(openedCaps.map(response=>response.status),Array(6).fill(200));
      const rejected=await fetch('http://127.0.0.1:19899'+eventsUrl,{headers:{
        origin,cookie:managerCookie,'x-planora-client-ip':testIp}});
      assert.equal(rejected.status,429);
      assert.equal((await rejected.json()).code,'SSE_CAPACITY');
    }finally{capControllers.forEach(controller=>controller.abort());}

    // Commit-order regression: an event from a long-running transaction cannot
    // be bypassed by an event that commits later but has a higher IDENTITY seq.
    const txA=new pg.Client({connectionString:migrationUrl});
    const txB=new pg.Client({connectionString:migrationUrl});
    await Promise.all([txA.connect(),txB.connect()]);
    try{
      const before=await owner.query('SELECT COALESCE(MAX(seq),0)::bigint AS max_seq FROM public.food_branch_event WHERE tenant_id=$1 AND branch_id=$2',[tenantA,branchA]);
      await txA.query('BEGIN');
      await txA.query('UPDATE public.food_table SET area=area WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND id=$4',[tenantA,companyA,branchA,tableId]);
      let laterCompleted=false;
      const later=txB.query('UPDATE public.food_product SET description=description WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND id=$4',[tenantA,companyA,branchA,product1]).then(value=>{laterCompleted=true;return value;});
      await delay(100);
      assert.equal(laterCompleted,false,'A segunda transação deve aguardar a ordem de commit da filial');
      await txA.query('COMMIT');
      await later;
      const events=await owner.query('SELECT seq,kind FROM public.food_branch_event WHERE tenant_id=$1 AND branch_id=$2 AND seq>$3 ORDER BY seq',[tenantA,branchA,before.rows[0].max_seq]);
      assert.deepEqual(events.rows.map(row=>row.kind),['table','product'],'Eventos devem seguir a ordem de commit');
      assert.ok(BigInt(events.rows[1].seq)>BigInt(events.rows[0].seq));
    }finally{
      await txA.query('ROLLBACK').catch(()=>{});
      await Promise.all([txA.end(),txB.end()]);
    }

    // Dedicated worker may delete expired SSE events, never recent ones.
    const pruningWorker=new pg.Client({connectionString:process.env.TEST_PROVISION_DATABASE_URL});
    await pruningWorker.connect();
    try{
      const old=(await owner.query("INSERT INTO public.food_branch_event(tenant_id,company_id,branch_id,kind,created_at) VALUES($1,$2,$3,'table',clock_timestamp()-interval '16 days') RETURNING seq",
        [tenantA,companyA,branchA])).rows[0];
      const pruned=await pruningWorker.query("SELECT public.food_prune_branch_events(clock_timestamp()-interval '15 days',100) AS deleted");
      assert.equal(pruned.rows[0].deleted,1,'Worker prunes an expired event');
      assert.equal((await owner.query('SELECT COUNT(*)::int AS n FROM public.food_branch_event WHERE seq=$1',[old.seq])).rows[0].n,0);
      await assert.rejects(()=>pruningWorker.query('SELECT public.food_prune_branch_events(clock_timestamp(),100)'),
        error=>error.code==='42501','Outbox retention cannot delete recent events');
    }finally{await pruningWorker.end();}

    // Sem sessão: 401. Origem errada: 403. Empresa de outra unidade: 404.
    assert.equal((await call(`/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/kitchen`)).status, 401);
    assert.equal((await call(`${endpoint()}/session`, { method: 'POST', body: {}, requestOrigin: 'https://evil.example' })).status, 403);
    // Leitor sem permissão não abre atendimento.
    assert.equal((await call(`${endpoint()}/session`, { method: 'POST', body: { partySize: 2, notes: '' }, cookie: readerCookie, key: randomUUID() })).status, 403);
    // Abertura com chave idempotente e repetição com a mesma chave.
    const openKey = randomUUID();
    const opened = await call(`${endpoint()}/session`, { method: 'POST', body: { partySize: 4, notes: 'Aniversário' }, cookie: managerCookie, key: openKey });
    assert.equal(opened.status, 201);
    const replay = await call(`${endpoint()}/session`, { method: 'POST', body: { partySize: 4, notes: 'Aniversário' }, cookie: managerCookie, key: openKey });
    assert.equal(replay.status, 200); assert.equal((await replay.json()).replayed, true);
    // Outra chave com a mesa ocupada: conflito informando o estado atual.
    const conflict = await call(`${endpoint()}/session`, { method: 'POST', body: { partySize: 2 }, cookie: managerCookie, key: randomUUID() });
    assert.equal(conflict.status, 409); assert.equal((await conflict.json()).code, 'TABLE_UNAVAILABLE');
    // Adicionar itens (um com repetição) e conferir totais reais.
    const addKey = randomUUID();
    const added1 = await call(`${endpoint()}/session/items`, { method: 'POST', body: { productId: product1, quantity: 1, notes: 'sem cebola' }, cookie: managerCookie, key: addKey });
    assert.equal(added1.status, 201);
    const replayItem = await call(`${endpoint()}/session/items`, { method: 'POST', body: { productId: product1, quantity: 1, notes: 'sem cebola' }, cookie: managerCookie, key: addKey });
    assert.equal(replayItem.status, 200);
    const added2 = await call(`${endpoint()}/session/items`, { method: 'POST', body: { productId: product2, quantity: 2 }, cookie: managerCookie, key: randomUUID() });
    assert.equal(added2.status, 201);
    const session = await (await call(`${endpoint()}/session`, { cookie: managerCookie })).json();
    assert.equal(session.session.items.length, 2);
    assert.equal(session.session.totalCents, 6990 + 2 * 1200);
    assert.equal(session.session.itemCount, 2);
    assert.equal(session.session.state, 'open');
    // A conta não pode ser solicitada com rascunhos pendentes (guarda no servidor).
    const earlyBill = await call(`${endpoint()}/session/request-bill`, { method: 'POST', body: {}, cookie: managerCookie });
    assert.equal(earlyBill.status, 409); assert.equal((await earlyBill.json()).code, 'BILL_PENDING_DRAFTS');
    // Enviar para a cozinha e reenviar sem efeito; conferir a fila.
    const sendResponse = await call(`${endpoint()}/session/send`, { method: 'POST', body: {}, cookie: managerCookie });
    assert.equal(sendResponse.status, 200);
    const sentFirst = await sendResponse.json();
    assert.equal(sentFirst.sent,2);
    assert.ok(typeof sentFirst.printJobId==='string');
    const firstPrintJobId=sentFirst.printJobId;
    const printQueueUrl=`/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/print-jobs`;
    assert.equal((await call(printQueueUrl)).status,401);
    // Ser membro da filial não autoriza ler dados de pedidos sem perfil Food.
    assert.equal((await call(printQueueUrl,{cookie:readerCookie})).status,403);
    const printQueue=await call(printQueueUrl,{cookie:managerCookie});
    assert.equal(printQueue.status,200);
    const jobs=(await printQueue.json());
    assert.equal(jobs.pendingCount,1);
    assert.equal(jobs.jobs.length,1);
    assert.equal(jobs.jobs[0].id,firstPrintJobId);
    assert.equal(jobs.jobs[0].payload.tableName,'Mesa 01');
    assert.deepEqual(jobs.jobs[0].payload.items.map(item=>item.name).sort(),['Pizza Calabresa','Refrigerante 2L']);
    assert.equal((await call(`${printQueueUrl}/${firstPrintJobId}/confirm`,{
      body:{},cookie:managerCookie,requestOrigin:'https://evil.example'})).status,403);
    assert.equal((await call(`${printQueueUrl}/${firstPrintJobId}/confirm`,{
      body:{unexpected:true},cookie:managerCookie})).status,400);
    assert.equal((await call(`${printQueueUrl}/${randomUUID()}/confirm`,{
      body:{},cookie:managerCookie})).status,404);
    assert.equal((await call(`${printQueueUrl}/${firstPrintJobId}/confirm`,{
      body:{},cookie:readerCookie})).status,403);

    // Terminal automático: somente gestor autorizado reserva uma via, uma tentativa por vez.
    const dispatchUrl=printQueueUrl+'/'+firstPrintJobId+'/dispatch';
    const reportUrl=printQueueUrl+'/'+firstPrintJobId+'/report';
    const printAttempt=randomUUID(),printTerminal=randomUUID();
    const dispatchBody={attemptId:printAttempt,terminalId:printTerminal,manualRetry:false,reason:''};
    assert.equal((await call(dispatchUrl,{body:dispatchBody,cookie:readerCookie})).status,403);
    assert.equal((await call(dispatchUrl,{body:dispatchBody,cookie:managerCookie,
      requestOrigin:'https://evil.example'})).status,403);
    const claimed=await call(dispatchUrl,{body:dispatchBody,cookie:managerCookie});
    if(claimed.status!==200){
      let debugMessage='';
      const debug=await runtime.connect();
      try{
        await debug.query('BEGIN');
        await debug.query("SELECT set_config('planora.tenant_id',$1,true),set_config('planora.user_id',$2,true)",[tenantA,manager]);
        const tried=await debug.query('SELECT public.food_print_dispatch_claim($1,$2,$3,$4,$5,$6,$7,$8) AS result',
          [tenantA,companyA,branchA,firstPrintJobId,printAttempt,printTerminal,false,'']);
        debugMessage='SQL '+JSON.stringify(tried.rows);
      }catch(error){debugMessage='SQL '+String(error.code)+' '+String(error.message);}
      finally{await debug.query('ROLLBACK').catch(()=>{});debug.release();}
      assert.equal(claimed.status,200,debugMessage+' HTTP '+JSON.stringify(await claimed.json()));
    }
    assert.equal((await claimed.json()).state,'claimed');
    const sameClaim=await call(dispatchUrl,{body:dispatchBody,cookie:managerCookie});
    assert.equal((await sameClaim.json()).replayed,true);
    const rivalClaim=await call(dispatchUrl,{body:{...dispatchBody,attemptId:randomUUID(),
      terminalId:randomUUID()},cookie:managerCookie});
    assert.equal(rivalClaim.status,409,'Segundo terminal não recebe a mesma via');
    assert.equal((await rivalClaim.json()).code,'ALREADY_DISPATCHED');
    const listClaimed=(await (await call(printQueueUrl,{cookie:managerCookie})).json()).jobs[0];
    assert.equal(listClaimed.dispatchStatus,'claimed');
    assert.equal(listClaimed.dispatchAttemptId,printAttempt);
    const falseReport=await call(reportUrl,{body:{attemptId:randomUUID(),state:'sent_to_socket'},
      cookie:managerCookie});
    assert.equal(falseReport.status,409,'Tentativa diferente não consegue mudar o despacho');
    assert.equal((await falseReport.json()).code,'ATTEMPT_CONFLICT');
    const socketReport=await call(reportUrl,{body:{attemptId:printAttempt,state:'sent_to_socket'},
      cookie:managerCookie});
    assert.equal(socketReport.status,200);
    assert.equal((await socketReport.json()).state,'sent_to_socket');
    assert.equal((await (await call(reportUrl,{body:{attemptId:printAttempt,
      state:'sent_to_socket'},cookie:managerCookie})).json()).replayed,true);
    assert.equal((await call(reportUrl,{body:{attemptId:printAttempt,state:'unknown'},
      cookie:managerCookie})).status,409,'Não alterar história de envio já reportada');
    const afterSocket=(await (await call(printQueueUrl,{cookie:managerCookie})).json()).jobs[0];
    assert.equal(afterSocket.dispatchStatus,'sent_to_socket');
    assert.equal(afterSocket.dispatchAttemptId,printAttempt);
    assert.equal((await owner.query('SELECT confirmed_at FROM public.food_print_job WHERE tenant_id=$1 AND id=$2',
      [tenantA,firstPrintJobId])).rows[0].confirmed_at,null,
      'Enviar ao socket não significa que o papel saiu');
    const manualRetryAttempt=randomUUID();
    assert.equal((await call(dispatchUrl,{body:{attemptId:manualRetryAttempt,terminalId:printTerminal,
      manualRetry:true,reason:'curto'},cookie:managerCookie})).status,400);
    const manualRetry=await call(dispatchUrl,{body:{attemptId:manualRetryAttempt,
      terminalId:printTerminal,manualRetry:true,reason:'Faltou papel na impressora'},
      cookie:managerCookie});
    assert.equal(manualRetry.status,200);
    assert.equal((await manualRetry.json()).state,'claimed');
    assert.equal((await call(reportUrl,{body:{attemptId:manualRetryAttempt,state:'unknown'},
      cookie:managerCookie})).status,200);
    const auditPrint=(await owner.query(
      'SELECT event FROM public.food_print_dispatch_event WHERE tenant_id=$1 AND job_id=$2 ORDER BY at,id',
      [tenantA,firstPrintJobId])).rows.map(x=>x.event);
    assert.deepEqual(auditPrint,['claimed','sent_to_socket','manual_retry','unknown']);

    const sentAgain = await call(`${endpoint()}/session/send`, { method: 'POST', body: {}, cookie: managerCookie });
    const sendRetryBody=await sentAgain.json();
    assert.equal(sendRetryBody.sent,0);
    assert.equal(sendRetryBody.printJobId,firstPrintJobId);
    const printJobCount=await owner.query(
      'SELECT count(*)::int AS count FROM public.food_print_job WHERE tenant_id=$1 AND session_id=$2',
      [tenantA,session.session.id]);

    const kitchen = await (await call(`/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/kitchen`, { cookie: managerCookie })).json();
    assert.deepEqual(kitchen.items.map(item => item.state).sort(), ['sent', 'sent']);
    // Avanço até pronto; entregue confirma; totais de itens conferem.
    const target = kitchen.items.find(item => item.name === 'Pizza Calabresa');
    assert.equal((await call(`${endpoint()}/session/items/${target.id}/advance`, { method: 'POST', body: { action: 'preparing' }, cookie: managerCookie })).status, 200);
    assert.equal((await call(`${endpoint()}/session/items/${target.id}/advance`, { method: 'POST', body: { action: 'ready' }, cookie: managerCookie })).status, 200);
    assert.equal((await call(`${endpoint()}/session/items/${target.id}/advance`, { method: 'POST', body: { action: 'delivered' }, cookie: managerCookie })).status, 200);
    const deliveredAgain = await call(`${endpoint()}/session/items/${target.id}/advance`, { method: 'POST', body: { action: 'delivered' }, cookie: managerCookie });
    assert.equal(deliveredAgain.status, 409);
    // Taxa vigente no instante da primeira conta; alterações posteriores não a modificam.
    const earlyConfigUrl = `/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/config`;
    assert.equal((await call(earlyConfigUrl, { method: 'PUT', body: { serviceFeePercent: 10 }, cookie: managerCookie })).status, 200);
    // Solicitar a conta: fica aguardando caixa e bloqueia novos itens.
    const bill = await call(`${endpoint()}/session/request-bill`, { method: 'POST', body: {}, cookie: managerCookie });
    const billBody = await bill.json();
    assert.equal(bill.status, 200); assert.equal(billBody.state, 'awaiting_bill');
    const lateItem = await call(`${endpoint()}/session/items`, { method: 'POST', body: { productId: product2, quantity: 1 }, cookie: managerCookie, key: randomUUID() });
    assert.equal(lateItem.status, 409); assert.equal((await lateItem.json()).code, 'SESSION_CLOSED');
    const tables = await (await call(`/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/tables`, { cookie: managerCookie })).json();
    const listed = tables.tables.find(item => item.id === tableId);
    assert.equal(listed.status, 'awaiting_bill');
    assert.equal(listed.session.totalCents, 10329);
    // Leitor enxerga a sessão (tem escopo) mas não muta nada.
    assert.equal((await call(`${endpoint()}/session`, { cookie: readerCookie })).status, 200);
    // Após solicitar a conta, enviar para a cozinha é recusado.
    const lateSend = await call(`${endpoint()}/session/send`, { method: 'POST', body: {}, cookie: managerCookie });
    assert.equal(lateSend.status, 409);
    assert.equal((await lateSend.json()).code, 'SESSION_CLOSED');
    const sessionAfter = await (await call(`${endpoint()}/session`, { cookie: managerCookie })).json();
    assert.deepEqual(sessionAfter.session.items.map(item => item.state).sort(), ['delivered', 'sent']);
    // Taxa de serviço: leitura para toda a unidade, escrita só para gestão, e valores reais na conta e no fechamento.
    const configUrl = `/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/config`;
    assert.equal((await call(configUrl, { method: 'PUT', body: { serviceFeePercent: 10 }, requestOrigin: 'https://evil.example' })).status, 403);
    assert.equal((await call(configUrl, { method: 'PUT', body: { serviceFeePercent: 10 }, cookie: readerCookie })).status, 403);
    const invalidFee = await call(configUrl, { method: 'PUT', body: { serviceFeePercent: 21 }, cookie: managerCookie });
    assert.equal(invalidFee.status, 400); assert.equal((await invalidFee.json()).code, 'INVALID_CONFIG');
    assert.equal((await call(configUrl, { method: 'PUT', body: { serviceFeePercent: 10 }, cookie: managerCookie })).status, 200);
    const readerConfig = await (await call(configUrl, { cookie: readerCookie })).json();
    assert.equal(readerConfig.serviceFeePercent, 10); assert.equal(readerConfig.canManage, false);
    assert.equal((await (await call(configUrl, { cookie: managerCookie })).json()).canManage, true);
    const sessionFee = await (await call(`${endpoint()}/session`, { cookie: managerCookie })).json();
    assert.equal(sessionFee.session.itemCents, 9390); assert.equal(sessionFee.session.feeCents, 939); assert.equal(sessionFee.session.totalCents, 9390 + 939); assert.equal(sessionFee.session.serviceFeePercent, 10);
    const tablesFee = await (await call(`/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/tables`, { cookie: managerCookie })).json();
    assert.equal(tablesFee.tables.find(item => item.id === tableId).session.totalCents, 10329);
    // Remoção da taxa por conta (C21.1): registrada em evento, refletida na comanda, nos cards e na conta; reversível.
    const feeUrl = `${endpoint()}/session/service-fee`;
    assert.equal((await call(feeUrl, { method: 'POST', body: { waived: true }, requestOrigin: 'https://evil.example', cookie: managerCookie })).status, 403);
    assert.equal((await call(feeUrl, { method: 'POST', body: { waived: 'yes' }, cookie: managerCookie })).status, 400);
    const waived = await call(feeUrl, { method: 'POST', body: { waived: true }, cookie: managerCookie });
    assert.equal(waived.status, 200); assert.deepEqual(await waived.json(), { feeWaived: true, changed: true });
    assert.deepEqual(await (await call(feeUrl, { method: 'POST', body: { waived: true }, cookie: managerCookie })).json(), { feeWaived: true, changed: false });
    const sessionWaived = (await (await call(`${endpoint()}/session`, { cookie: managerCookie })).json()).session;
    assert.equal(sessionWaived.feeWaived, true); assert.equal(sessionWaived.feeCents, 0); assert.equal(sessionWaived.totalCents, 9390);
    const waivedEvent = sessionWaived.events.find(event => event.event === 'fee_waived');
    assert.deepEqual(waivedEvent.details, { serviceFeePercent: 10, itemCents: 9390, feeCents: 939 });
    const tablesWaived = await (await call(`/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/tables`, { cookie: managerCookie })).json();
    assert.equal(tablesWaived.tables.find(item => item.id === tableId).session.totalCents, 9390);
    const billWaived = await (await call(`${endpoint()}/session/request-bill`, { method: 'POST', body: {}, cookie: managerCookie })).json();
    assert.equal(billWaived.feeCents, 0); assert.equal(billWaived.totalCents, 9390); assert.equal(billWaived.feeWaived, true);
    assert.deepEqual(await (await call(feeUrl, { method: 'POST', body: { waived: false }, cookie: managerCookie })).json(), { feeWaived: false, changed: true });
    assert.ok((await (await call(`${endpoint()}/session`, { cookie: managerCookie })).json()).session.events.some(event => event.event === 'fee_restored'));
    const billFee = await (await call(`${endpoint()}/session/request-bill`, { method: 'POST', body: {}, cookie: managerCookie })).json();
    assert.equal(billFee.feeCents, 939); assert.equal(billFee.totalCents, 10329);
    // Regressão: alterar a taxa geral para 0 depois da conta não altera o valor apresentado.
    assert.equal((await call(configUrl, { method: 'PUT', body: { serviceFeePercent: 0 }, cookie: managerCookie })).status, 200);
    const frozenBill = await (await call(`${endpoint()}/session/request-bill`, { method: 'POST', body: {}, cookie: managerCookie })).json();
    assert.equal(frozenBill.totalCents, 10329); assert.equal(frozenBill.serviceFeePercent, 10);
    const frozenSession = (await (await call(`${endpoint()}/session`, { cookie: readerCookie })).json()).session;
    assert.equal(frozenSession.serviceFeePercent, 10); assert.equal(frozenSession.feeCents, 939);
    const frozenTables = await (await call(`/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/tables`, { cookie: managerCookie })).json();
    assert.equal(frozenTables.tables.find(item => item.id === tableId).session.totalCents, 10329);
    // A API exige a sessão original: após resposta perdida, nunca tentar
    // identificar automaticamente um novo atendimento pela mesa.
    const closingSessionId = sessionFee.session.id;
    assert.equal((await call(`${endpoint()}/session/close`, { method: 'POST', body: { method: 'cash' }, cookie: managerCookie })).status, 400);
    assert.equal((await call(`${endpoint()}/session/close`, { method: 'POST', body: { method: 'cash', sessionId: 'not-a-uuid' }, cookie: managerCookie })).status, 400);
    assert.equal((await call(`${endpoint()}/session/close`, { method: 'POST', body: { method: 'cash', sessionId: randomUUID() }, cookie: managerCookie })).status, 404);
    assert.equal((await call(`${endpoint()}/session/close`, { method: 'POST', body: { method: 'cash', sessionId: closingSessionId }, cookie: readerCookie })).status, 403);
    const paid = await call(`${endpoint()}/session/close`, { method: 'POST', body: { method: 'cash', sessionId: closingSessionId }, cookie: managerCookie });
    assert.equal(paid.status, 200);
    const paidBody = await paid.json();
    assert.equal(paidBody.amountCents, 10329); assert.equal(paidBody.feeCents, 939); assert.equal(paidBody.replayed, false);
    // A primeira resposta poderia ter se perdido: o reenvio encontra o
    // recebimento original e não cria um segundo evento financeiro.
    const retryClose = await call(`${endpoint()}/session/close`, { method: 'POST', body: { method: 'cash', sessionId: closingSessionId }, cookie: managerCookie });
    assert.equal(retryClose.status, 200);
    assert.deepEqual(await retryClose.json(), { state: 'closed', amountCents: 10329, feeCents: 939, method: 'cash', replayed: true });
    const retryWithDifferentMethod = await call(`${endpoint()}/session/close`, { method: 'POST', body: { method: 'pix', sessionId: closingSessionId }, cookie: managerCookie });
    assert.equal(retryWithDifferentMethod.status, 200);
    assert.equal((await retryWithDifferentMethod.json()).method, 'cash');
    const payment = await owner.query('SELECT amount_cents::int AS "amountCents", fee_cents::int AS "feeCents" FROM public.food_payment WHERE tenant_id=$1 AND session_id=$2', [tenantA, (sessionFee.session.id)]);
    assert.equal(payment.rowCount, 1); assert.equal(payment.rows[0].amountCents, 10329); assert.equal(payment.rows[0].feeCents, 939);
    // A comanda permanece recuperável depois que o atendimento foi encerrado.
    assert.equal(printJobCount.rows[0].count,1);
    assert.equal((await (await call(printQueueUrl,{cookie:managerCookie})).json()).pendingCount,1);
    const printAck=await call(`${printQueueUrl}/${firstPrintJobId}/confirm`,{body:{},cookie:managerCookie});
    assert.equal(printAck.status,200);
    assert.deepEqual(await printAck.json(),{state:'confirmed',replayed:false});
    const printAckRetry=await call(`${printQueueUrl}/${firstPrintJobId}/confirm`,{body:{},cookie:managerCookie});
    assert.equal(printAckRetry.status,200);
    assert.deepEqual(await printAckRetry.json(),{state:'confirmed',replayed:true});
    assert.equal((await (await call(printQueueUrl,{cookie:managerCookie})).json()).pendingCount,0);
    const persistedPrint=await owner.query(
      'SELECT confirmed_by,confirmed_at,payload FROM public.food_print_job WHERE tenant_id=$1 AND id=$2',
      [tenantA,firstPrintJobId]);
    assert.equal(persistedPrint.rows[0].confirmed_by,manager);
    assert.ok(persistedPrint.rows[0].confirmed_at);
    assert.equal(persistedPrint.rows[0].payload.items.length,2);
    // Indicadores da empresa: o resumo soma apenas pagamentos reais do dia, no fuso da empresa.
    const companyUrl = `/api/tenant-contexts/${tenantA}/companies/${companyA}/food`;
    const summary = await (await call(`${companyUrl}/summary`, { cookie: managerCookie })).json();
    assert.equal(summary.todayRevenueCents, 10329); assert.equal(summary.todayOrders, 1); assert.equal(summary.todayTicketCents, 10329);
    assert.equal(summary.occupied, 0); assert.equal(summary.free, 1);
    // Pedidos: histórico real com estado, mesa, taxa e forma de pagamento.
    const orders = await (await call(`${companyUrl}/orders?limit=10`, { cookie: managerCookie })).json();
    assert.equal(orders.orders.length, 1);
    assert.equal(orders.orders[0].state, 'closed'); assert.equal(orders.orders[0].tableName, 'Mesa 01'); assert.equal(orders.orders[0].branchName, 'Salão');
    assert.equal(orders.orders[0].method, 'cash'); assert.equal(orders.orders[0].itemCents, 9390); assert.equal(orders.orders[0].feeCents, 939); assert.equal(orders.orders[0].totalCents, 10329);
    assert.equal(orders.orders[0].serviceFeePercent, null); // percentual antigo não é recuperável; não mostrar a configuração atual como histórica.
    assert.equal((await call(`${companyUrl}/orders?limit=0`, { cookie: managerCookie })).status, 400);
    assert.equal((await call(`${companyUrl}/orders?limit=abc`, { cookie: managerCookie })).status, 400);
    // Financeiro: pagamentos e totais por forma, sem valores estimados.
    const finance = await (await call(`${companyUrl}/finance?days=7`, { cookie: managerCookie })).json();
    assert.deepEqual(finance.totals, { revenueCents: 10329, feeCents: 939, orders: 1, ticketCents: 10329 });
    assert.deepEqual(finance.methods, [{ method: 'cash', amountCents: 10329, orders: 1 }]);
    assert.equal(finance.payments.length, 1); assert.equal(finance.payments[0].tableName, 'Mesa 01'); assert.equal(finance.payments[0].receivedBy, 'Garçom Teste');
    assert.equal((await call(`${companyUrl}/finance?days=0`, { cookie: managerCookie })).status, 400);
    // Relatórios: série diária preenche todos os dias, com totais e itens vendidos.
    const report = await (await call(`${companyUrl}/reports?days=7`, { cookie: managerCookie })).json();
    assert.equal(report.series.length, 7); assert.equal(report.series.at(-1).revenueCents, 10329); assert.equal(report.series.at(-1).orders, 1);
    assert.deepEqual(report.totals, { revenueCents: 10329, orders: 1, ticketCents: 10329 });
    assert.deepEqual(report.methods, [{ method: 'cash', amountCents: 10329, orders: 1 }]);
    assert.ok(report.topProducts.length >= 2); assert.ok(report.topProducts.every(item => item.quantity >= 1 && item.revenueCents > 0));
    assert.equal((await call(`${companyUrl}/reports?days=366`, { cookie: managerCookie })).status, 400);

    // Uma alteração posterior da configuração não pode reescrever o valor da taxa já recebida.
    assert.equal((await call(configUrl, { method: 'PUT', body: { serviceFeePercent: 0 }, cookie: managerCookie })).status, 200);
    const archived = await (await call(`${companyUrl}/orders?limit=10`, { cookie: managerCookie })).json();
    assert.equal(archived.orders[0].feeCents, 939);
    assert.equal(archived.orders[0].totalCents, 10329);
    assert.equal(archived.orders[0].serviceFeePercent, null);

    // Regressão: mais de 500 recebimentos não podem truncar faturamento nem meios de pagamento.
    // Sessões já fechadas são inseridas apenas no banco de teste isolado, sem simular cobranças.
    await owner.query(`WITH extra_sessions AS (
      INSERT INTO public.food_table_session (tenant_id,company_id,branch_id,table_id,opened_by,state,closed_at,request_key)
      SELECT $1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text,'closed',clock_timestamp(),gen_random_uuid()
      FROM generate_series(1,501)
      RETURNING id
    )
    INSERT INTO public.food_payment (tenant_id,company_id,branch_id,session_id,method,amount_cents,fee_cents,received_by)
    SELECT $1::uuid,$2::uuid,$3::uuid,id,'pix',200,20,$5::text FROM extra_sessions`,
    [tenantA, companyA, branchA, tableId, manager]);
    const fullFinance = await (await call(`${companyUrl}/finance?days=7`, { cookie: managerCookie })).json();
    assert.equal(fullFinance.payments.length, 500);
    assert.deepEqual(fullFinance.totals, {
      revenueCents: 110529, feeCents: 10959, orders: 502, ticketCents: Math.round(110529 / 502),
    });
    assert.deepEqual(fullFinance.methods, [
      { method: 'pix', amountCents: 100200, orders: 501 },
      { method: 'cash', amountCents: 10329, orders: 1 },
    ]);

    // Edição de produto: só gestão, com validação e conflito de nome.
    const patchUrl = `/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/products/${product1}`;
    const edit = { name: 'Pizza Calabresa Especial', description: 'Grande · 8 fatias', category: 'Pizzas', priceCents: 7490 };
    assert.equal((await call(patchUrl, { method: 'PATCH', body: edit, cookie: readerCookie })).status, 403);
    assert.equal((await call(patchUrl, { method: 'PATCH', body: edit, cookie: managerCookie, requestOrigin: 'https://evil.example' })).status, 403);
    assert.equal((await call(patchUrl, { method: 'PATCH', body: { ...edit, priceCents: 0 }, cookie: managerCookie })).status, 400);
    const patched = await call(patchUrl, { method: 'PATCH', body: edit, cookie: managerCookie });
    assert.equal(patched.status, 200); assert.deepEqual((await patched.json()).product, { id: product1, ...edit });
    assert.equal((await call(patchUrl, { method: 'PATCH', body: { ...edit, name: 'Refrigerante 2L' }, cookie: managerCookie })).status, 409);
    assert.equal((await call(`/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/products/${randomUUID()}`, { method: 'PATCH', body: edit, cookie: managerCookie })).status, 404);
    // Clientes: cadastro idempotente, edição auditada e leitura restrita à unidade.
    const customerUrl = `/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/customers`;
    assert.equal((await call(customerUrl)).status, 401);
    const customer = { name: 'Maria Souza', phone: '(11) 98888-7777', notes: 'Sem cebola' };
    assert.equal((await call(customerUrl, { method: 'POST', body: customer, cookie: readerCookie, key: randomUUID() })).status, 403);
    assert.equal((await call(customerUrl, { method: 'POST', body: { ...customer, phone: '123' }, cookie: managerCookie, key: randomUUID() })).status, 400);
    const customerKey = randomUUID();
    const createdCustomer = await call(customerUrl, { method: 'POST', body: customer, cookie: managerCookie, key: customerKey });
    assert.equal(createdCustomer.status, 201);
    const customerBody = await createdCustomer.json();
    assert.equal(customerBody.customer.name, 'Maria Souza'); assert.equal(customerBody.customer.phone, '11988887777'); assert.equal(customerBody.replayed, false);
    const replayCustomer = await call(customerUrl, { method: 'POST', body: customer, cookie: managerCookie, key: customerKey });
    assert.equal(replayCustomer.status, 200); assert.equal((await replayCustomer.json()).replayed, true);
    assert.equal((await call(customerUrl, { method: 'POST', body: { ...customer, name: 'Outra Pessoa' }, cookie: managerCookie, key: customerKey })).status, 409);
    const customerList = await (await call(customerUrl, { cookie: managerCookie })).json();
    assert.equal(customerList.canManage, true); assert.equal(customerList.customers.length, 1);
    const readerList = await call(customerUrl, { cookie: readerCookie });
    assert.equal(readerList.status, 200); assert.equal((await readerList.json()).canManage, false);
    const customerEdit = { name: 'Maria Souza Lima', phone: '1133334444', notes: '' };
    const customerPatch = `${customerUrl}/${customerBody.customer.id}`;
    assert.equal((await call(customerPatch, { method: 'PATCH', body: customerEdit, cookie: readerCookie })).status, 403);
    const patchedCustomer = await call(customerPatch, { method: 'PATCH', body: customerEdit, cookie: managerCookie });
    assert.equal(patchedCustomer.status, 200); assert.deepEqual((await patchedCustomer.json()).customer, { id: customerBody.customer.id, ...customerEdit });
    assert.equal((await call(`${customerUrl}/${randomUUID()}`, { method: 'PATCH', body: customerEdit, cookie: managerCookie })).status, 404);

    // Clientes agora podem ser vinculados a uma comanda aberta, com auditabilidade.
    const linkedTableId=randomUUID();
    await owner.query('INSERT INTO public.food_table (tenant_id,company_id,branch_id,id,name,area,capacity,created_by,request_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [tenantA,companyA,branchA,linkedTableId,'Mesa Cliente','Salão',2,manager,randomUUID()]);
    const linkedSessionUrl=`/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/tables/${linkedTableId}/session`;
    const linkedOpen=await call(linkedSessionUrl,{method:'POST',body:{partySize:2,notes:''},cookie:managerCookie,key:randomUUID()});
    assert.equal(linkedOpen.status,201);
    const customerLinkUrl=`${linkedSessionUrl}/customer`;
    assert.equal((await call(customerLinkUrl,{method:'POST',body:{customerId:customerBody.customer.id},cookie:readerCookie})).status,403);
    assert.equal((await call(customerLinkUrl,{method:'POST',body:{customerId:'invalid'},cookie:managerCookie})).status,400);
    const unknownCustomer=await call(customerLinkUrl,{method:'POST',body:{customerId:randomUUID()},cookie:managerCookie});
    assert.equal(unknownCustomer.status,404);assert.equal((await unknownCustomer.json()).code,'CUSTOMER_NOT_FOUND');
    const attached=await call(customerLinkUrl,{method:'POST',body:{customerId:customerBody.customer.id},cookie:managerCookie});
    assert.equal(attached.status,200);
    assert.deepEqual(await attached.json(),{customerId:customerBody.customer.id,customerName:'Maria Souza Lima',changed:true});
    const attachedSession=(await (await call(linkedSessionUrl,{cookie:readerCookie})).json()).session;
    assert.equal(attachedSession.customerId,customerBody.customer.id);
    assert.equal(attachedSession.customerName,'Maria Souza Lima');
    assert.ok(attachedSession.events.some(event=>event.event==='customer_linked'));
    const sameLink=await (await call(customerLinkUrl,{method:'POST',body:{customerId:customerBody.customer.id},cookie:managerCookie})).json();
    assert.equal(sameLink.changed,false);
    const detached=await (await call(customerLinkUrl,{method:'POST',body:{customerId:null},cookie:managerCookie})).json();
    assert.deepEqual(detached,{customerId:null,customerName:null,changed:true});
    const unlinkedSession=(await (await call(linkedSessionUrl,{cookie:readerCookie})).json()).session;
    assert.equal(unlinkedSession.customerId,null);
    assert.ok(unlinkedSession.events.some(event=>event.event==='customer_unlinked'));

    // Estoque: saldo inicial, ajustes com motivo e recusa de saída maior que o saldo.
    const stockUrl = `/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/stock`;
    assert.equal((await call(stockUrl)).status, 401);
    assert.equal((await call(stockUrl, { method: 'POST', body: { name: 'Muçarela', unit: 'caixa', quantity: 1, minQuantity: 0 }, cookie: managerCookie, key: randomUUID() })).status, 400);
    const item = { name: 'Muçarela', unit: 'kg', quantity: 2.5, minQuantity: 0.5 };
    assert.equal((await call(stockUrl, { method: 'POST', body: item, cookie: readerCookie, key: randomUUID() })).status, 403);
    const stockKey = randomUUID();
    const createdItem = await call(stockUrl, { method: 'POST', body: item, cookie: managerCookie, key: stockKey });
    assert.equal(createdItem.status, 201);
    const itemBody = await createdItem.json();
    assert.equal(itemBody.item.quantity, 2.5); assert.equal(itemBody.item.unit, 'kg');
    assert.equal((await call(stockUrl, { method: 'POST', body: item, cookie: managerCookie, key: stockKey })).status, 200);
    assert.equal((await call(stockUrl, { method: 'POST', body: item, cookie: managerCookie, key: randomUUID() })).status, 409);
    const stockList = await (await call(stockUrl, { cookie: managerCookie })).json();
    assert.equal(stockList.canManage, true); assert.equal(stockList.items.length, 1); assert.equal(stockList.items[0].quantity, 2.5);
    const adjustUrl = `${stockUrl}/${itemBody.item.id}/adjust`;
    assert.equal((await call(adjustUrl, { method: 'POST', body: { delta: 5, reason: 'compra' }, cookie: readerCookie, key: randomUUID() })).status, 403);
    const missingKey = await call(adjustUrl, { method: 'POST', body: { delta: 1, reason: 'compra' }, cookie: managerCookie });
    assert.equal(missingKey.status, 400); assert.equal((await missingKey.json()).code, 'INVALID_IDEMPOTENCY_KEY');
    assert.equal((await call(adjustUrl, { method: 'POST', body: { delta: 2, reason: 'roubo' }, cookie: managerCookie, key: randomUUID() })).status, 400);
    assert.equal((await call(adjustUrl, { method: 'POST', body: { delta: 0, reason: 'compra' }, cookie: managerCookie, key: randomUUID() })).status, 400);
    const adjustmentKey = randomUUID(), adjustment = { delta: 5.25, reason: 'compra', note: 'nota 12' };
    const added = await call(adjustUrl, { method: 'POST', body: adjustment, cookie: managerCookie, key: adjustmentKey });
    assert.equal(added.status, 200); assert.equal((await added.json()).item.quantity, 7.75);
    const adjustmentReplay = await call(adjustUrl, { method: 'POST', body: adjustment, cookie: managerCookie, key: adjustmentKey });
    assert.equal(adjustmentReplay.status, 200); assert.equal((await adjustmentReplay.json()).item.quantity, 7.75);
    const adjustmentConflict = await call(adjustUrl, { method: 'POST', body: { delta: 1, reason: 'compra' }, cookie: managerCookie, key: adjustmentKey });
    assert.equal(adjustmentConflict.status, 409); assert.equal((await adjustmentConflict.json()).code, 'IDEMPOTENCY_CONFLICT');
    const reduced = await call(adjustUrl, { method: 'POST', body: { delta: -2.25, reason: 'consumo' }, cookie: managerCookie, key: randomUUID() });
    assert.equal(reduced.status, 200); assert.equal((await reduced.json()).item.quantity, 5.5);
    assert.equal((await call(adjustUrl, { method: 'POST', body: { delta: -99, reason: 'perda' }, cookie: managerCookie, key: randomUUID() })).status, 409);
    assert.equal((await call(`${stockUrl}/${randomUUID()}/adjust`, { method: 'POST', body: { delta: 1, reason: 'compra' }, cookie: managerCookie, key: randomUUID() })).status, 404);
    const earlier = await call(adjustUrl, { method: 'POST', body: adjustment, cookie: managerCookie, key: adjustmentKey });
    assert.equal(earlier.status, 200); assert.equal((await earlier.json()).item.quantity, 7.75);
    const movements = await owner.query('SELECT delta::text AS delta, reason FROM public.food_stock_movement WHERE tenant_id=$1 AND branch_id=$2 ORDER BY created_at', [tenantA, branchA]);
    assert.deepEqual(movements.rows, [{ delta: '5.250', reason: 'compra' }, { delta: '-2.250', reason: 'consumo' }]);
    // Paginação real: o limite de 100 registros não pode ocultar clientes nem estoque.
    await owner.query(`INSERT INTO public.food_customer (tenant_id,company_id,branch_id,name,phone,notes,created_by,request_key)
      SELECT $1::uuid,$2::uuid,$3::uuid,'Cliente paginado '||g,'','',$4::text,gen_random_uuid()
      FROM generate_series(1,101) g`, [tenantA, companyA, branchA, manager]);
    const firstCustomers = await (await call(customerUrl, { cookie: managerCookie })).json();
    assert.equal(firstCustomers.customers.length, 100);
    assert.ok(firstCustomers.nextCursor);
    const moreCustomers = await (await call(`${customerUrl}?cursor=${firstCustomers.nextCursor}`, { cookie: managerCookie })).json();
    assert.equal(moreCustomers.customers.length, 2);
    assert.equal(moreCustomers.nextCursor, null);
    assert.equal((await call(`${customerUrl}?cursor=invalid`, { cookie: managerCookie })).status, 400);
    await owner.query(`INSERT INTO public.food_stock_item (tenant_id,company_id,branch_id,name,unit,quantity,min_quantity,created_by,request_key)
      SELECT $1::uuid,$2::uuid,$3::uuid,'Ingrediente paginado '||g,'kg',1,0,$4::text,gen_random_uuid()
      FROM generate_series(1,101) g`, [tenantA, companyA, branchA, manager]);
    const firstStock = await (await call(stockUrl, { cookie: managerCookie })).json();
    assert.equal(firstStock.items.length, 100);
    assert.ok(firstStock.nextCursor);
    const moreStock = await (await call(`${stockUrl}?cursor=${firstStock.nextCursor}`, { cookie: managerCookie })).json();
    assert.equal(moreStock.items.length, 2);
    assert.equal(moreStock.nextCursor, null);
    assert.equal((await call(`${stockUrl}?cursor=invalid`, { cookie: managerCookie })).status, 400);

    // PDV: venda de balcão com total calculado no banco, reenvio seguro e reflexo no financeiro.
    const posUrl = `/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/pos/sales`;
    assert.equal((await call(posUrl)).status, 401);
    assert.equal((await call(posUrl, { method: 'POST', body: { method: 'pix', items: [{ productId: product1, quantity: 1 }] }, cookie: readerCookie, key: randomUUID() })).status, 403);
    assert.equal((await call(posUrl, { method: 'POST', body: { method: 'pix', items: [{ productId: product1, quantity: 1 }] }, cookie: managerCookie })).status, 400);
    assert.equal((await call(posUrl, { method: 'POST', body: { method: 'pix', items: [{ productId: product1, quantity: 0 }] }, cookie: managerCookie, key: randomUUID() })).status, 400);
    assert.equal((await call(posUrl, { method: 'POST', body: { method: 'pix', items: [{ productId: product1, quantity: 1 }] }, cookie: managerCookie, key: randomUUID(), requestOrigin: 'https://evil.example' })).status, 403);
    const unknownPosProduct = await call(posUrl, { method: 'POST', body: { method: 'pix', items: [{ productId: randomUUID(), quantity: 1 }] }, cookie: managerCookie, key: randomUUID() });
    assert.equal(unknownPosProduct.status, 404); assert.equal((await unknownPosProduct.json()).code, 'PRODUCT_NOT_FOUND');
    const posKey = randomUUID();
    const cart = { method: 'card_debit', items: [{ productId: product1, quantity: 2 }, { productId: product2, quantity: 1 }] };
    const beforePosFinance = await (await call(`${companyUrl}/finance?days=7`, { cookie: managerCookie })).json();
    const posResponse = await call(posUrl, { method: 'POST', body: cart, cookie: managerCookie, key: posKey });
    assert.equal(posResponse.status, 201);
    const pos = await posResponse.json();
    assert.equal(pos.replayed, false); assert.equal(pos.sale.method, 'card_debit');
    assert.equal(pos.sale.amountCents, 2 * 7490 + 1200);
    assert.equal(pos.sale.items.length, 2);
    assert.equal(pos.sale.items[0].name, 'Pizza Calabresa Especial');
    const posReplay = await call(posUrl, { method: 'POST', body: cart, cookie: managerCookie, key: posKey });
    assert.equal(posReplay.status, 200);
    const posReplayBody = await posReplay.json();
    assert.equal(posReplayBody.replayed, true); assert.equal(posReplayBody.sale.id, pos.sale.id);
    const posConflict = await call(posUrl, { method: 'POST', body: { ...cart, method: 'cash' }, cookie: managerCookie, key: posKey });
    assert.equal(posConflict.status, 409); assert.equal((await posConflict.json()).code, 'IDEMPOTENCY_CONFLICT');
    const listPos = await (await call(`${posUrl}?limit=10`, { cookie: managerCookie })).json();
    assert.equal(listPos.sales.length, 1); assert.equal(listPos.sales[0].amountCents, 16180);
    assert.equal((await call(`${posUrl}?limit=0`, { cookie: managerCookie })).status, 400);
    const afterPosFinance = await (await call(`${companyUrl}/finance?days=7`, { cookie: managerCookie })).json();
    assert.equal(afterPosFinance.totals.revenueCents, beforePosFinance.totals.revenueCents + 16180);
    assert.equal(afterPosFinance.totals.orders, beforePosFinance.totals.orders + 1);
    assert.equal(afterPosFinance.totals.feeCents, beforePosFinance.totals.feeCents);
    assert.ok(afterPosFinance.methods.some(item => item.method === 'card_debit' && item.amountCents === 16180 && item.orders === 1));
    const afterPosReport = await (await call(`${companyUrl}/reports?days=7`, { cookie: managerCookie })).json();
    assert.ok(afterPosReport.methods.some(item => item.method === 'card_debit' && item.amountCents === 16180));
    assert.ok(afterPosReport.topProducts.some(item => item.name === 'Pizza Calabresa Especial' && item.quantity === 2));
    const posOverview = await (await call(`${companyUrl}/summary`, { cookie: managerCookie })).json();
    assert.equal(posOverview.todayRevenueCents, afterPosFinance.totals.revenueCents);
    assert.equal(posOverview.todayOrders, afterPosFinance.totals.orders);
    const recentOrders = await (await call(`${companyUrl}/orders?limit=200`, { cookie: managerCookie })).json();
    assert.ok(recentOrders.orders.some(item => item.id === pos.sale.id && item.tableName === 'Balcão' && item.totalCents === 16180));
    const savedSale = await owner.query('SELECT COUNT(*)::int AS count FROM public.food_pos_sale WHERE tenant_id=$1 AND id=$2', [tenantA, pos.sale.id]);
    assert.equal(savedSale.rows[0].count, 1);

    // Segurança do perfil de garçom: um único login não pode passar por UI
    // para manipular financeiro, dados de clientes, KDS, estoque ou caixa.
    const staffUrl=`/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food/staff`;
    const branchUrl=`/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchA}/food`;
    const waiterEmail=`reader-${reader}@example.test`;
    assert.equal((await (await call(`/api/tenant-contexts/${tenantA}/companies/${companyA}/food/workspace`,{cookie:readerCookie})).json()).role,'standard');
    assert.equal((await call(staffUrl,{cookie:readerCookie})).status,403);
    assert.equal((await call(staffUrl,{body:{email:waiterEmail,enabled:true},cookie:readerCookie})).status,403);
    assert.equal((await call(staffUrl,{body:{email:waiterEmail,enabled:true},cookie:managerCookie,requestOrigin:'https://evil.example'})).status,403);
    assert.equal((await call(staffUrl,{body:{email:waiterEmail,enabled:true,role:'superadmin'},cookie:managerCookie})).status,400);
    assert.equal((await call(staffUrl,{body:{email:'absent@example.test',enabled:true},cookie:managerCookie})).status,404);
    assert.equal((await call(staffUrl,{body:{email:waiterEmail,enabled:true},cookie:managerCookie})).status,200);
    assert.deepEqual(await (await call(staffUrl,{body:{email:waiterEmail,enabled:true},cookie:managerCookie})).json(),{enabled:true,changed:false});
    const staffList=await call(staffUrl,{cookie:managerCookie});
    assert.equal(staffList.status,200);
    assert.ok((await staffList.json()).waiters.some(waiter=>waiter.email===waiterEmail));
    assert.equal((await call(staffUrl,{cookie:readerCookie})).status,403);
    assert.equal((await (await call(`/api/tenant-contexts/${tenantA}/companies/${companyA}/food/workspace`,{cookie:readerCookie})).json()).role,'waiter');

    const waiterTables=await (await call(`${branchUrl}/tables`,{cookie:readerCookie})).json();
    assert.equal(waiterTables.canManage,false);assert.equal(waiterTables.canServe,true);
    assert.equal((await call(`${branchUrl}/tables`,{
      body:{name:'Mesa Invasão',area:'Salão',capacity:2},cookie:readerCookie,key:randomUUID()})).status,403);
    assert.equal((await call(`${branchUrl}/products`,{
      body:{name:'Extra',description:'',category:'Outros',priceCents:100},cookie:readerCookie,key:randomUUID()})).status,403);
    assert.equal((await call(`${branchUrl}/staff`,{body:{email:waiterEmail,enabled:false},cookie:readerCookie})).status,403);
    for(const resource of [
      `/api/tenant-contexts/${tenantA}/companies/${companyA}/food/summary`,
      `/api/tenant-contexts/${tenantA}/companies/${companyA}/food/finance`,
      `/api/tenant-contexts/${tenantA}/companies/${companyA}/food/reports`,
      `/api/tenant-contexts/${tenantA}/companies/${companyA}/food/orders`,
      `${branchUrl}/stock`,`${branchUrl}/customers`,`${branchUrl}/pos/sales`,`${branchUrl}/kitchen`,
    ])assert.equal((await call(resource,{cookie:readerCookie})).status,403,`garçom acessou: ${resource}`);
    assert.equal((await call(`${branchUrl}/config`,{body:{serviceFeePercent:10},cookie:readerCookie,method:'PUT'})).status,403);

    // Prova multiunidade: o garçom não pode atender mesa de outra filial,
    // mesmo que conheça seus UUIDs.
    const wrongBranch=`/api/tenant-contexts/${tenantA}/companies/${companyA}/branches/${branchB}/food/tables`;
    assert.ok([403,404].includes((await call(wrongBranch,{cookie:readerCookie})).status));
    const waiterTableId=randomUUID();
    await owner.query('INSERT INTO public.food_table (tenant_id,company_id,branch_id,id,name,area,capacity,created_by,request_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [tenantA,companyA,branchA,waiterTableId,'Mesa Garçom','Salão',2,manager,randomUUID()]);
    const waiterSession=`${branchUrl}/tables/${waiterTableId}/session`;
    assert.equal((await call(waiterSession,{body:{partySize:2,notes:''},cookie:readerCookie,key:randomUUID()})).status,201);
    const waiterAdded=await call(`${waiterSession}/items`,{
      body:{productId:product2,quantity:1,notes:'sem gelo'},cookie:readerCookie,key:randomUUID()});
    assert.equal(waiterAdded.status,201);
    const waiterItem=(await waiterAdded.json()).item;
    const waiterSend=await call(`${waiterSession}/send`,{body:{},cookie:readerCookie});
    assert.equal(waiterSend.status,200);
    const waiterPrintJobId=(await waiterSend.json()).printJobId;
    assert.ok(typeof waiterPrintJobId==='string');
    const waiterPrintJobs=(await (await call(printQueueUrl,{cookie:readerCookie})).json());
    assert.equal(waiterPrintJobs.pendingCount,1);
    assert.equal(waiterPrintJobs.jobs[0].id,waiterPrintJobId);
    const waiterPrintAck=await call(`${printQueueUrl}/${waiterPrintJobId}/confirm`,{body:{},cookie:readerCookie});
    assert.equal(waiterPrintAck.status,200);
    assert.deepEqual(await waiterPrintAck.json(),{state:'confirmed',replayed:false});
    // Stress de histórico: 215 eventos persistidos não podem criar resposta ilimitada
    // quando dezenas de celulares consultam as mesas repetidamente.
    const sessionKey=(await (await call(waiterSession,{cookie:readerCookie})).json()).session.id;
    await owner.query(`INSERT INTO public.food_session_event
      (tenant_id,company_id,branch_id,session_id,actor,event,details,at)
      SELECT $1,$2,$3,$4,$5,'item_updated','{}'::jsonb,
        clock_timestamp() + g * interval '1 millisecond'
      FROM generate_series(1,215) AS g`,
      [tenantA,companyA,branchA,sessionKey,reader]);
    const limitedHistory=(await (await call(waiterSession,{cookie:readerCookie})).json()).session;
    assert.equal(limitedHistory.eventsTruncated,true);
    assert.equal(limitedHistory.events.length,200);
    assert.ok(new Date(limitedHistory.events[0].at)<=new Date(limitedHistory.events.at(-1).at));

    // A API não é barreira única: PostgreSQL nega diretamente KDS/cancelamentos
    // ao mesmo papel runtime, mesmo quando a função SECURITY DEFINER é invocada
    // fora do endpoint Express.
    // Simular resquício de permissão gerencial concedida antes da escala de garçom.
    // O papel atual de garçom deve prevalecer para qualquer função de caixa.
    await owner.query(`INSERT INTO public.food_table_permission
      (tenant_id,company_id,branch_id,user_id,permission)
      VALUES ($1,$2,$3,$4,'manage')`,[tenantA,companyA,branchA,reader]);
    const rawClient=await runtime.connect();
    try{
      await rawClient.query('BEGIN');
      await rawClient.query("SELECT set_config('planora.tenant_id',$1,true),set_config('planora.user_id',$2,true)",
        [tenantA,reader]);
      for(const action of ['preparing','ready','cancelled']){
        const attempt=await rawClient.query(
          'SELECT public.food_advance_item($1,$2,$3,$4,$5,$6,$7) AS result',
          [tenantA,companyA,branchA,waiterTableId,(await (await call(waiterSession,{cookie:readerCookie})).json()).session.id,waiterItem.id,action]);
        assert.equal(attempt.rows[0].result,'forbidden',`SQL permitiu ação ${action} para garçom`);
      }
      const sId=limitedHistory.id;
      const deniedMoneyQueries=[
        ['food_lock_service_manage','SELECT public.food_lock_service_manage($1,$2,$3) AS allowed',
          [tenantA,companyA,branchA]],
      ];
      const functionPermission=await rawClient.query(
        "SELECT has_function_privilege(current_user,'public.food_financial_manager_only(uuid,uuid,uuid)','EXECUTE') AS allowed");
      assert.equal(functionPermission.rows[0].allowed,false,'helper interno vazou EXECUTE ao runtime');
      // Manager-only helpers must stay false even when legacy manage permission exists.
      for(const [label,query,args] of deniedMoneyQueries) {
        const result=await rawClient.query(query,args);
        assert.equal(result.rows[0].allowed,false,`SQL concedeu privilégio: ${label}`);
      }
      for(const [label,query,args] of [
        ['close','SELECT public.food_close_session($1,$2,$3,$4,$5,$6) AS result',
          [tenantA,companyA,branchA,waiterTableId,sId,'cash']],
        ['split','SELECT public.food_close_session_split($1,$2,$3,$4,$5,$6::jsonb) AS result',
          [tenantA,companyA,branchA,waiterTableId,sId,JSON.stringify([
            {method:'cash',amountCents:100},{method:'pix',amountCents:100}])]],
        ['waiver','SELECT public.food_set_session_fee_waiver($1,$2,$3,$4,$5,$6) AS result',
          [tenantA,companyA,branchA,waiterTableId,sId,true]],
        ['fee','SELECT public.food_set_service_fee($1,$2,$3,$4) AS result',
          [tenantA,companyA,branchA,10]],
        ['pos','SELECT public.food_pos_checkout($1,$2,$3,$4,$5,$6) AS result',
          [tenantA,companyA,branchA,JSON.stringify([{productId:product2,quantity:1}]),'cash',randomUUID()]],
      ]){
        const result=await rawClient.query(query,args);
        assert.equal(result.rows[0].result.error,'forbidden',`SQL liberou finanças: ${label}`);
      }
      await rawClient.query('ROLLBACK');
    }finally{rawClient.release();}
    // Remover permissão histórica para continuar verificando a revogação normal.
    await owner.query(`DELETE FROM public.food_table_permission
      WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND user_id=$4 AND permission='manage'`,
      [tenantA,companyA,branchA,reader]);
    assert.equal((await call(`${waiterSession}/items/${waiterItem.id}/advance`,{
      body:{action:'preparing'},cookie:readerCookie})).status,403);
    assert.equal((await call(`${waiterSession}/items/${waiterItem.id}/advance`,{
      body:{action:'cancelled'},cookie:readerCookie})).status,403);
    // Sem KDS: entregar diretamente um item impresso/confirmado é possível.
    assert.equal((await call(`${waiterSession}/items/${waiterItem.id}/advance`,{
      body:{action:'delivered'},cookie:readerCookie})).status,200);
    assert.equal((await call(`${waiterSession}/service-fee`,{body:{waived:true},cookie:readerCookie})).status,403);
    assert.equal((await call(`${waiterSession}/close`,{body:{method:'cash',sessionId:sessionKey},cookie:readerCookie})).status,403);
    assert.equal((await call(`${waiterSession}/request-bill`,{body:{},cookie:readerCookie})).status,200);
    assert.equal((await call(`${waiterSession}/close`,{body:{method:'cash',sessionId:sessionKey},cookie:managerCookie})).status,200);
    assert.equal((await call(staffUrl,{body:{email:waiterEmail,enabled:false},cookie:managerCookie})).status,200);
    assert.equal((await (await call(`/api/tenant-contexts/${tenantA}/companies/${companyA}/food/workspace`,{cookie:readerCookie})).json()).role,'standard');
    assert.equal((await call(`${branchUrl}/tables/${waiterTableId}/session`,{body:{partySize:2,notes:''},cookie:readerCookie,key:randomUUID()})).status,403);
    const audit=await owner.query("SELECT action FROM public.food_staff_audit WHERE tenant_id=$1 AND company_id=$2 AND target_user_id=$3 ORDER BY created_at,id",[tenantA,companyA,reader]);
    assert.deepEqual(audit.rows.map(row=>row.action),['assigned','removed']);

    // Um novo atendimento permite fechar a conta em duas formas manuais.
    // Repetições, mudança do total e acessos sem autorização não podem
    // duplicar recebimentos nem liberar valores incorretos.
    const splitTableId=randomUUID();
    await owner.query(`INSERT INTO public.food_table
      (tenant_id,company_id,branch_id,id,name,area,capacity,created_by,request_key)
      VALUES ($1,$2,$3,$4,'Mesa Dividida','Salão',4,$5,$6)`,
      [tenantA,companyA,branchA,splitTableId,manager,randomUUID()]);
    const splitUrl=`${branchUrl}/tables/${splitTableId}/session`;
    const splitOpen=await call(splitUrl,{
      body:{partySize:2,notes:''},cookie:managerCookie,key:randomUUID()});
    assert.equal(splitOpen.status,201);
    const splitSession=(await splitOpen.json()).session.id;
    assert.equal((await call(`${splitUrl}/items`,{
      body:{productId:product2,quantity:1},cookie:managerCookie,key:randomUUID()})).status,201);
    assert.equal((await call(`${splitUrl}/send`,{body:{},cookie:managerCookie})).status,200);
    const splitQuote=await (await call(`${splitUrl}/request-bill`,{
      body:{},cookie:managerCookie})).json();
    const splitTotal=splitQuote.totalCents;
    assert.ok(splitTotal>2);
    const splitParts=[{method:'cash',amountCents:Math.ceil(splitTotal/2)},
      {method:'pix',amountCents:Math.floor(splitTotal/2)}];
    const splitBody={sessionId:splitSession,parts:splitParts};
    assert.equal((await call(`${splitUrl}/close-split`,{body:splitBody})).status,401);
    assert.equal((await call(`${splitUrl}/close-split`,{
      body:splitBody,cookie:readerCookie})).status,403);
    assert.equal((await call(`${splitUrl}/close-split`,{
      body:splitBody,cookie:managerCookie,requestOrigin:'https://evil.example'})).status,403);
    assert.equal((await call(`${splitUrl}/close-split`,{
      body:{...splitBody,parts:[{method:'pix',amountCents:splitTotal+1}]},
      cookie:managerCookie})).status,400);
    const mismatch=await call(`${splitUrl}/close-split`,{
      body:{...splitBody,parts:[{method:'cash',amountCents:1},{method:'pix',amountCents:1}]},
      cookie:managerCookie});
    assert.equal(mismatch.status,409);
    assert.equal((await mismatch.json()).code,'AMOUNT_CHANGED');
    const splitClose=await call(`${splitUrl}/close-split`,{body:splitBody,cookie:managerCookie});
    assert.equal(splitClose.status,200);
    assert.deepEqual(await splitClose.json(),{state:'closed',method:'mixed',
      amountCents:splitTotal,feeCents:splitQuote.feeCents,replayed:false});
    const splitReplay=await call(`${splitUrl}/close-split`,{body:splitBody,cookie:managerCookie});
    assert.equal(splitReplay.status,200);
    assert.equal((await splitReplay.json()).replayed,true);
    const altered=await call(`${splitUrl}/close-split`,{
      body:{...splitBody,parts:[{method:'pix',amountCents:splitParts[0].amountCents},
        {method:'cash',amountCents:splitParts[1].amountCents}]},cookie:managerCookie});
    assert.equal(altered.status,409);
    assert.equal((await altered.json()).code,'SPLIT_CONFLICT');
    const savedSplit=await owner.query(`SELECT p.amount_cents::bigint AS total,
        p.method,a.ordinal,a.method AS part_method,a.amount_cents::bigint AS amount
      FROM public.food_payment p JOIN public.food_payment_split a
        ON a.tenant_id=p.tenant_id AND a.company_id=p.company_id
        AND a.branch_id=p.branch_id AND a.payment_id=p.id
      WHERE p.tenant_id=$1 AND p.session_id=$2 ORDER BY a.ordinal`,
      [tenantA,splitSession]);
    assert.equal(savedSplit.rows.length,2);
    assert.equal(savedSplit.rows[0].method,'mixed');
    assert.equal(Number(savedSplit.rows[0].total),splitTotal);
    assert.deepEqual(savedSplit.rows.map(row=>({method:row.part_method,amountCents:Number(row.amount)})),splitParts);
    const splitFinance=await (await call(`${companyUrl}/finance?days=7`,{cookie:managerCookie})).json();
    const splitEntry=splitFinance.payments.find(item=>item.method==='mixed'&&item.amountCents===splitTotal);
    assert.ok(splitEntry,'O fechamento dividido deve constar no extrato financeiro');
    assert.deepEqual(splitEntry.parts,splitParts);
    assert.equal(splitFinance.methods.some(method=>method.method==='mixed'),false);
    assert.equal(splitFinance.methods.reduce((acc,method)=>acc+method.amountCents,0),
      splitFinance.totals.revenueCents,'O financeiro não pode duplicar receita da divisão');
    const splitReport=await (await call(`${companyUrl}/reports?days=7`,{cookie:managerCookie})).json();
    assert.equal(splitReport.methods.some(method=>method.method==='mixed'),false);
    assert.equal(splitReport.methods.reduce((acc,method)=>acc+method.amountCents,0),
      splitReport.totals.revenueCents,'O relatório deve somar as formas sem valor duplicado');

    // Delivery: reserva de preços, transições e pagamento manual sem gateway.
    const deliveryUrl=branchUrl+'/deliveries', deliveryKey=randomUUID();
    const deliveryPayload={customerName:'Cliente Entrega',phone:'11988887777',
      address:'Rua Exemplo 123, Centro',notes:'Portão cinza',
      items:[{productId:product2,quantity:2}]};
    assert.equal((await call(deliveryUrl)).status,401);
    assert.equal((await call(deliveryUrl,{cookie:readerCookie})).status,403);
    assert.equal((await call(deliveryUrl,{body:deliveryPayload,cookie:readerCookie,key:randomUUID()})).status,403);
    assert.equal((await call(deliveryUrl,{body:deliveryPayload,cookie:managerCookie,
      requestOrigin:'https://evil.example',key:randomUUID()})).status,403);
    assert.equal((await call(deliveryUrl,{body:{...deliveryPayload,phone:'abc'},cookie:managerCookie,key:randomUUID()})).status,400);
    const createdDelivery=await call(deliveryUrl,{body:deliveryPayload,cookie:managerCookie,key:deliveryKey});
    assert.equal(createdDelivery.status,201);
    const createdDeliveryBody=await createdDelivery.json();
    assert.equal(createdDeliveryBody.totalCents,2400);
    assert.equal(createdDeliveryBody.replayed,false);
    const deliveryId=createdDeliveryBody.id,deliveryDetail=deliveryUrl+'/'+deliveryId;
    const retryDelivery=await call(deliveryUrl,{body:deliveryPayload,cookie:managerCookie,key:deliveryKey});
    assert.equal(retryDelivery.status,200);
    assert.equal((await retryDelivery.json()).replayed,true);
    const conflictDelivery=await call(deliveryUrl,{body:{...deliveryPayload,notes:'Outro'},
      cookie:managerCookie,key:deliveryKey});
    assert.equal(conflictDelivery.status,409);
    assert.equal((await conflictDelivery.json()).code,'IDEMPOTENCY_CONFLICT');
    const deliveryList=(await (await call(deliveryUrl,{cookie:managerCookie})).json()).orders;
    const freshDelivery=deliveryList.find(item=>item.id===deliveryId);
    assert.equal(freshDelivery.customerName,'Cliente Entrega');
    assert.deepEqual(freshDelivery.items.map(i=>({name:i.name,quantity:i.quantity})),
      [{name:'Refrigerante 2L',quantity:2}]);
    const payUrl=deliveryDetail+'/receive',transitionUrl=deliveryDetail+'/transition';
    const earlyPayment=await call(payUrl,{body:{method:'cash'},cookie:managerCookie});
    assert.equal(earlyPayment.status,409);
    assert.equal((await earlyPayment.json()).code,'NOT_DELIVERED');
    assert.equal((await call(transitionUrl,{body:{state:'delivered'},cookie:managerCookie})).status,409);
    const states=['preparing','ready','out_for_delivery','delivered'];
    for(const state of states){
      assert.equal((await call(transitionUrl,{body:{state},cookie:readerCookie})).status,403);
      const updated=await call(transitionUrl,{body:{state},cookie:managerCookie});
      assert.equal(updated.status,200);
      assert.equal((await updated.json()).replayed,false);
      const replayStep=await call(transitionUrl,{body:{state},cookie:managerCookie});
      assert.equal((await replayStep.json()).replayed,true);
    }
    const payDelivery=await call(payUrl,{body:{method:'pix'},cookie:managerCookie});
    assert.equal(payDelivery.status,200);
    assert.deepEqual(await payDelivery.json(),{amountCents:2400,method:'pix',replayed:false});
    const payReplay=await call(payUrl,{body:{method:'pix'},cookie:managerCookie});
    assert.equal((await payReplay.json()).replayed,true);
    const payConflict=await call(payUrl,{body:{method:'cash'},cookie:managerCookie});
    assert.equal(payConflict.status,409);
    assert.equal((await payConflict.json()).code,'METHOD_CONFLICT');
    const paidDelivery=(await (await call(deliveryUrl,{cookie:managerCookie})).json()).orders.find(x=>x.id===deliveryId);
    assert.equal(paidDelivery.state,'delivered');
    assert.equal(paidDelivery.paidMethod,'pix');
    assert.ok(paidDelivery.paidAt);
    const persistedDelivery=await owner.query('SELECT count(*)::int AS count FROM public.food_delivery_event WHERE tenant_id=$1 AND order_id=$2',[tenantA,deliveryId]);
    assert.equal(persistedDelivery.rows[0].count,6);
    const financeDelivery=(await (await call(companyUrl+'/finance?days=7',{cookie:managerCookie})).json());
    assert.ok(financeDelivery.payments.some(p=>p.id===deliveryId&&p.tableName==='Entrega'&&p.amountCents===2400));
    assert.equal(financeDelivery.methods.reduce((sum,p)=>sum+p.amountCents,0),financeDelivery.totals.revenueCents);
    const reportDelivery=(await (await call(companyUrl+'/reports?days=7',{cookie:managerCookie})).json());
    assert.equal(reportDelivery.methods.reduce((sum,p)=>sum+p.amountCents,0),reportDelivery.totals.revenueCents);
    assert.ok(reportDelivery.topProducts.some(p=>p.name==='Refrigerante 2L'));

    // Conta por ITENS: criação, permissão, valor congelado, idempotência e auditoria.
    const byItemsTable=randomUUID();
    await owner.query("INSERT INTO public.food_table (tenant_id,company_id,branch_id,id,name,area,capacity,created_by,request_key) VALUES ($1,$2,$3,$4,'Mesa Por Itens','Salao',4,$5,$6)",
      [tenantA,companyA,branchA,byItemsTable,manager,randomUUID()]);
    const byItemsEndpoint=branchUrl+'/tables/'+byItemsTable+'/session';
    const openedItems=await call(byItemsEndpoint,{
      body:{partySize:2,notes:''},cookie:managerCookie,key:randomUUID()});
    assert.equal(openedItems.status,201);
    const byItemsSession=(await openedItems.json()).session.id;
    const lineA=await call(byItemsEndpoint+'/items',{
      body:{productId:product1,quantity:1,notes:''},cookie:managerCookie,key:randomUUID()});
    const lineB=await call(byItemsEndpoint+'/items',{
      body:{productId:product2,quantity:2,notes:''},cookie:managerCookie,key:randomUUID()});
    assert.equal(lineA.status,201);assert.equal(lineB.status,201);
    const lineAId=(await lineA.json()).item.id,lineBId=(await lineB.json()).item.id;
    assert.equal((await call(byItemsEndpoint+'/send',{body:{},cookie:managerCookie})).status,200);
    const byItemsQuote=await call(byItemsEndpoint+'/request-bill',{body:{},cookie:managerCookie});
    assert.equal(byItemsQuote.status,200);
    const quoted=await byItemsQuote.json();
    const fullSession=(await (await call(byItemsEndpoint,{cookie:managerCookie})).json()).session;
    const baseA=fullSession.items.find(item=>item.id===lineAId).unitPriceCents;
    const baseB=fullSession.items.find(item=>item.id===lineBId).unitPriceCents*2;
    assert.equal(baseA+baseB,quoted.itemCents);
    const feeA=Math.floor(baseA*quoted.feeCents/quoted.itemCents);
    const portions=[{method:'cash',amountCents:baseA+feeA},
      {method:'pix',amountCents:baseB+quoted.feeCents-feeA}];
    const allocations=[{itemId:lineAId,payer:1,quantity:1},
      {itemId:lineBId,payer:2,quantity:2}];
    const byItemsBody={sessionId:byItemsSession,parts:portions,allocations};
    const byItemsClose=byItemsEndpoint+'/close-items';
    assert.equal((await call(byItemsClose,{body:byItemsBody})).status,401);
    assert.equal((await call(byItemsClose,{body:byItemsBody,cookie:readerCookie})).status,403);
    assert.equal((await call(byItemsClose,{body:byItemsBody,cookie:managerCookie,
      requestOrigin:'https://evil.example'})).status,403);
    assert.equal((await call(byItemsClose,{body:{...byItemsBody,
      allocations:[allocations[0],allocations[0]]},cookie:managerCookie})).status,400);
    const missing=await call(byItemsClose,{body:{...byItemsBody,
      allocations:[{...allocations[0],quantity:1},
        {...allocations[1],quantity:1}]},cookie:managerCookie});
    assert.equal(missing.status,400,'Não pode omitir quantidade na conta');
    const badTotal=await call(byItemsClose,{body:{...byItemsBody,
      parts:[{method:'cash',amountCents:portions[0].amountCents+1},portions[1]]},
      cookie:managerCookie});
    assert.equal(badTotal.status,409);
    assert.equal((await badTotal.json()).code,'AMOUNT_CHANGED');
    const paidByItems=await call(byItemsClose,{body:byItemsBody,cookie:managerCookie});
    assert.equal(paidByItems.status,200);
    assert.deepEqual(await paidByItems.json(),{state:'closed',method:'mixed',
      amountCents:quoted.totalCents,feeCents:quoted.feeCents,replayed:false});
    const replayByItems=await call(byItemsClose,{body:byItemsBody,cookie:managerCookie});
    assert.equal(replayByItems.status,200);
    assert.equal((await replayByItems.json()).replayed,true);
    const changedAlloc=await call(byItemsClose,{body:{...byItemsBody,
      allocations:[{...allocations[0],payer:2},{...allocations[1],payer:1}]},
      cookie:managerCookie});
    assert.equal(changedAlloc.status,409);
    assert.equal((await changedAlloc.json()).code,'SPLIT_CONFLICT');
    const assignmentRows=await owner.query(
      'SELECT payer_ordinal,item_id,quantity FROM public.food_payment_item_assignment WHERE tenant_id=$1 AND item_id=ANY($2::uuid[]) ORDER BY payer_ordinal',
      [tenantA,[lineAId,lineBId]]);
    assert.equal(assignmentRows.rows.length,2);
    assert.deepEqual(assignmentRows.rows.map(row=>row.payer_ordinal),[1,2]);
    const paymentCount=await owner.query(
      'SELECT count(*)::int AS count FROM public.food_payment WHERE tenant_id=$1 AND session_id=$2',
      [tenantA,byItemsSession]);
    assert.equal(paymentCount.rows[0].count,1,'O mesmo atendimento não pode faturar duas vezes');

    // FICHAS TÉCNICAS e consumo automático: mesmo stock em mesa, POS e delivery.
    const autoStock=await call(stockUrl,{body:{name:'Muçarela Auto',unit:'kg',
      quantity:2,minQuantity:0.5},cookie:managerCookie,key:randomUUID()});
    assert.equal(autoStock.status,201);
    const ingredientId=(await autoStock.json()).item.id;
    const autoRecipeUrl=branchUrl+'/products/'+product1+'/recipe';
    assert.equal((await call(autoRecipeUrl)).status,401);
    assert.equal((await call(autoRecipeUrl,{cookie:readerCookie})).status,403);
    const emptyRecipe=(await (await call(autoRecipeUrl,{cookie:managerCookie})).json());
    assert.deepEqual(emptyRecipe.items,[],'Sem ficha técnica não existe baixa presumida');
    const recipeBody={items:[{stockItemId:ingredientId,quantityPerProduct:0.25}]};
    const deniedRecipe=await call(autoRecipeUrl,{body:recipeBody,cookie:readerCookie,method:'PUT'});
    assert.equal(deniedRecipe.status,403);
    assert.equal((await call(autoRecipeUrl,{body:recipeBody,cookie:managerCookie,
      method:'PUT',requestOrigin:'https://evil.example'})).status,403);
    assert.equal((await call(autoRecipeUrl,{body:{items:[recipeBody.items[0],recipeBody.items[0]]},
      cookie:managerCookie,method:'PUT'})).status,400);
    const validRecipe=await call(autoRecipeUrl,{body:recipeBody,cookie:managerCookie,method:'PUT'});
    assert.equal(validRecipe.status,200);
    assert.equal((await validRecipe.json()).replayed,false);
    assert.equal((await (await call(autoRecipeUrl,{body:recipeBody,cookie:managerCookie,method:'PUT'})).json()).replayed,true);
    const recipeAudit=await owner.query('SELECT count(*)::int AS count FROM public.food_recipe_audit WHERE tenant_id=$1 AND product_id=$2',
      [tenantA,product1]);
    assert.equal(recipeAudit.rows[0].count,1,'Gravar uma única revisão por receita nova');
    const quantityFor=async id=>Number((await owner.query('SELECT quantity FROM public.food_stock_item WHERE tenant_id=$1 AND id=$2',[tenantA,id])).rows[0].quantity);
    const autoSaleKey=randomUUID(),autoSale={items:[{productId:product1,quantity:2}],method:'cash'};
    const firstAutoPos=await call(posUrl,{body:autoSale,cookie:managerCookie,key:autoSaleKey});
    assert.equal(firstAutoPos.status,201);
    const firstAutoSaleId=(await firstAutoPos.json()).sale.id;
    assert.equal(await quantityFor(ingredientId),1.5,'Venda de duas unidades consome 0,500 kg');
    assert.equal((await call(posUrl,{body:autoSale,cookie:managerCookie,key:autoSaleKey})).status,200);
    assert.equal(await quantityFor(ingredientId),1.5,'Retry da venda não duplica consumo');
    const insufficientSale=await call(posUrl,{body:{items:[{productId:product1,quantity:7}],method:'pix'},
      cookie:managerCookie,key:randomUUID()});
    assert.equal(insufficientSale.status,409);
    assert.equal((await insufficientSale.json()).code,'INSUFFICIENT_STOCK');
    assert.equal(await quantityFor(ingredientId),1.5,'Insuficiência não retira estoque nem cria venda');
    const failCount=await owner.query('SELECT count(*)::int AS count FROM public.food_stock_auto_movement WHERE tenant_id=$1 AND stock_item_id=$2',
      [tenantA,ingredientId]);
    assert.equal(failCount.rows[0].count,1);
    const autoTable=randomUUID(),autoTableUrl=branchUrl+'/tables/'+autoTable+'/session';
    await owner.query("INSERT INTO public.food_table(tenant_id,company_id,branch_id,id,name,area,capacity,created_by,request_key) VALUES($1,$2,$3,$4,'Mesa Estoque','Salao',2,$5,$6)",
      [tenantA,companyA,branchA,autoTable,manager,randomUUID()]);
    const newAutoSession=await call(autoTableUrl,{body:{partySize:1,notes:''},cookie:managerCookie,key:randomUUID()});
    assert.equal(newAutoSession.status,201);
    const autoSession=(await newAutoSession.json()).session.id;
    assert.ok(typeof autoSession==='string'&&autoSession.length>0);
    const newAutoLine=await call(autoTableUrl+'/items',{body:{productId:product1,quantity:1,notes:''},
      cookie:managerCookie,key:randomUUID()});
    assert.equal(newAutoLine.status,201);
    const autoLineId=(await newAutoLine.json()).item.id;
    assert.equal(await quantityFor(ingredientId),1.5,'Rascunho ainda não consome estoque');
    const sentAuto=await call(autoTableUrl+'/send',{body:{},cookie:managerCookie});
    assert.equal(sentAuto.status,200);
    assert.equal((await sentAuto.json()).sent,1);
    assert.equal(await quantityFor(ingredientId),1.25,'Comanda enviada consome 0,250 kg');
    assert.equal((await call(autoTableUrl+'/send',{body:{},cookie:managerCookie})).status,200);
    assert.equal(await quantityFor(ingredientId),1.25,'Repetição do envio não duplica baixa');
    const cancelAuto=await call(autoTableUrl+'/items/'+autoLineId+'/advance',{
      body:{action:'cancelled'},cookie:managerCookie});
    assert.equal(cancelAuto.status,200);
    assert.equal(await quantityFor(ingredientId),1.25,'Cancelamento após envio exige ajuste manual, sem reposição presumida');
    const autoDeliveryKey=randomUUID(),autoDelivery={customerName:'Entrega Estoque',
      phone:'11988887777',address:'Rua Verde, 777',notes:'',
      items:[{productId:product1,quantity:2}]};
    const newAutoDelivery=await call(deliveryUrl,{body:autoDelivery,cookie:managerCookie,key:autoDeliveryKey});
    assert.equal(newAutoDelivery.status,201);
    const autoDeliveryId=(await newAutoDelivery.json()).id;
    assert.equal(await quantityFor(ingredientId),0.75,'Delivery cadastrado consome quantidade configurada');
    assert.equal((await call(deliveryUrl,{body:autoDelivery,cookie:managerCookie,key:autoDeliveryKey})).status,200);
    assert.equal(await quantityFor(ingredientId),0.75,'Retry delivery não duplica baixa');
    assert.equal((await call(deliveryUrl+'/'+autoDeliveryId+'/transition',{body:{state:'cancelled'},cookie:managerCookie})).status,200);
    assert.equal(await quantityFor(ingredientId),0.75,'Cancelamento delivery exige conciliação de estoque pelo gerente');
    const moveSources=(await owner.query('SELECT source_kind,source_id,quantity_used,quantity_after FROM public.food_stock_auto_movement WHERE tenant_id=$1 AND stock_item_id=$2 ORDER BY source_kind',
      [tenantA,ingredientId])).rows;
    assert.deepEqual(moveSources.map(row=>row.source_kind),['delivery','pos','table']);
    assert.deepEqual(moveSources.map(row=>Number(row.quantity_used)),[0.5,0.5,0.25]);
    assert.ok(moveSources.some(row=>row.source_kind==='pos'&&row.source_id===firstAutoSaleId));
    assert.ok(moveSources.some(row=>row.source_kind==='table'&&row.source_id===autoLineId));
    assert.ok(moveSources.some(row=>row.source_kind==='delivery'&&row.source_id===autoDeliveryId));
    // Dois ingredientes: se o segundo acabar, a movimentação do primeiro deve ser desfeita.
    const secondStock=await call(stockUrl,{body:{name:'Embalagem Auto',unit:'un',quantity:0.5,minQuantity:0},
      cookie:managerCookie,key:randomUUID()});
    assert.equal(secondStock.status,201);
    const secondId=(await secondStock.json()).item.id;
    const secondRecipe=await call(branchUrl+'/products/'+product2+'/recipe',{method:'PUT',
      body:{items:[{stockItemId:ingredientId,quantityPerProduct:0.1},
        {stockItemId:secondId,quantityPerProduct:0.4}]},
      cookie:managerCookie});
    assert.equal(secondRecipe.status,200);
    const beforeFirst=await quantityFor(ingredientId),beforeSecond=await quantityFor(secondId);
    const failAtomicPos=await call(posUrl,{body:{items:[{productId:product2,quantity:2}],method:'cash'},
      cookie:managerCookie,key:randomUUID()});
    assert.equal(failAtomicPos.status,409);
    assert.equal((await failAtomicPos.json()).code,'INSUFFICIENT_STOCK');
    assert.equal(await quantityFor(ingredientId),beforeFirst,'Rollback do primeiro insumo por insuficiência no segundo');
    assert.equal(await quantityFor(secondId),beforeSecond);
    const noPartial=await owner.query('SELECT count(*)::int AS count FROM public.food_stock_auto_movement WHERE tenant_id=$1 AND product_id=$2',
      [tenantA,product2]);
    assert.equal(noPartial.rows[0].count,0);

    // Caixa por turno: somente dinheiro físico lançado durante a abertura,
    // mesmo que Pix/cartão e receitas anteriores continuem no Financeiro geral.
    const cashUrl=branchUrl+'/cash-shifts',openingKey=randomUUID();
    assert.equal((await call(cashUrl)).status,401);
    assert.equal((await call(cashUrl,{cookie:readerCookie})).status,403);
    assert.equal((await call(cashUrl,{body:{openingCashCents:10000},cookie:readerCookie,key:randomUUID()})).status,403);
    assert.equal((await call(cashUrl,{body:{openingCashCents:10000},cookie:managerCookie,
      key:randomUUID(),requestOrigin:'https://evil.example'})).status,403);
    const openedCash=await call(cashUrl,{body:{openingCashCents:10000},cookie:managerCookie,key:openingKey});
    assert.equal(openedCash.status,200);
    const cashierId=(await openedCash.json()).id;
    assert.ok(typeof cashierId==='string'&&cashierId.length>0);
    const cashReplay=await call(cashUrl,{body:{openingCashCents:10000},cookie:managerCookie,key:openingKey});
    assert.equal((await cashReplay.json()).replayed,true);
    assert.equal((await call(cashUrl,{body:{openingCashCents:5000},cookie:managerCookie,key:openingKey})).status,409);
    assert.equal((await call(cashUrl,{body:{openingCashCents:5000},cookie:managerCookie,key:randomUUID()})).status,409);
    const firstShift=(await (await call(cashUrl,{cookie:managerCookie})).json()).shifts[0];
    assert.equal(firstShift.id,cashierId);
    assert.equal(firstShift.recordedCashCents,0,'Não atribuir vendas antigas ao turno novo');
    assert.equal(firstShift.expectedCashCents,10000);
    const cashPosKey=randomUUID();
    const cashPosBody={items:[{productId:product1,quantity:1}],method:'cash'};
    const cashPos=await call(posUrl,{body:cashPosBody,cookie:managerCookie,key:cashPosKey});
    assert.equal(cashPos.status,201);
    assert.equal((await call(posUrl,{body:cashPosBody,cookie:managerCookie,key:cashPosKey})).status,200);
    const shiftAfterPos=(await (await call(cashUrl,{cookie:managerCookie})).json()).shifts[0];
    assert.equal(shiftAfterPos.recordedCashCents,7490,'Venda repetida não duplica recibo no turno');
    // Um split misto só lança a parte em dinheiro, nunca o Pix.
    const cashTable=randomUUID(),cashTableUrl=branchUrl+'/tables/'+cashTable+'/session';
    await owner.query("INSERT INTO public.food_table(tenant_id,company_id,branch_id,id,name,area,capacity,created_by,request_key) VALUES($1,$2,$3,$4,'Mesa Caixa','Salao',2,$5,$6)",
      [tenantA,companyA,branchA,cashTable,manager,randomUUID()]);
    const cashOpened=await call(cashTableUrl,{body:{partySize:2,notes:''},cookie:managerCookie,key:randomUUID()});
    assert.equal(cashOpened.status,201);
    const cashSession=(await cashOpened.json()).session.id;
    assert.equal((await call(cashTableUrl+'/items',{body:{productId:product2,quantity:1,notes:''},
      cookie:managerCookie,key:randomUUID()})).status,201);
    assert.equal((await call(cashTableUrl+'/send',{body:{},cookie:managerCookie})).status,200);
    const cashBill=await call(cashTableUrl+'/request-bill',{body:{},cookie:managerCookie});
    assert.equal(cashBill.status,200);
    const quoteCash=await cashBill.json();
    const cashPortion=Math.floor(quoteCash.totalCents/2);
    const mixedCash=await call(cashTableUrl+'/close-split',{body:{
      sessionId:cashSession,parts:[{method:'cash',amountCents:cashPortion},
        {method:'pix',amountCents:quoteCash.totalCents-cashPortion}]},cookie:managerCookie});
    assert.equal(mixedCash.status,200);
    const afterMixed=(await (await call(cashUrl,{cookie:managerCookie})).json()).shifts[0];
    assert.equal(afterMixed.recordedCashCents,7490+cashPortion,
      'Split em dois métodos contabiliza somente a parte em dinheiro');
    const cashDelivery=await call(deliveryUrl,{body:{customerName:'Entrega Caixa',
      phone:'11988886666',address:'Rua do Caixa, 77',notes:'',
      items:[{productId:product1,quantity:1}]},cookie:managerCookie,key:randomUUID()});
    assert.equal(cashDelivery.status,201);
    const cashDeliveryId=(await cashDelivery.json()).id;
    for(const state of ['preparing','ready','out_for_delivery','delivered'])
      assert.equal((await call(deliveryUrl+'/'+cashDeliveryId+'/transition',
        {body:{state},cookie:managerCookie})).status,200);
    assert.equal((await call(deliveryUrl+'/'+cashDeliveryId+'/receive',
      {body:{method:'cash'},cookie:managerCookie})).status,200);
    const receipts=(await (await call(cashUrl,{cookie:managerCookie})).json()).shifts[0];
    const expectedCashReceived=7490+cashPortion+7490;
    assert.equal(receipts.recordedCashCents,expectedCashReceived);
    const linked=(await owner.query('SELECT source_kind,source_part FROM public.food_cash_shift_tender WHERE tenant_id=$1 AND shift_id=$2 ORDER BY source_kind',
      [tenantA,cashierId])).rows;
    assert.deepEqual(linked.map(x=>x.source_kind),['delivery','pos','table']);
    assert.equal(linked.find(x=>x.source_kind==='table').source_part,1);
    const moveUrl=cashUrl+'/'+cashierId+'/movements',supplementKey=randomUUID();
    const supplement={kind:'suprimento',amountCents:2000,note:'Troco adicional'};
    assert.equal((await call(moveUrl,{body:supplement,cookie:managerCookie,key:supplementKey})).status,200);
    assert.equal((await (await call(moveUrl,{body:supplement,cookie:managerCookie,key:supplementKey})).json()).replayed,true);
    const insufficientWithdrawal=await call(moveUrl,{body:{kind:'sangria',amountCents:99999999,note:'Excesso'},
      cookie:managerCookie,key:randomUUID()});
    assert.equal(insufficientWithdrawal.status,409);
    assert.equal((await insufficientWithdrawal.json()).code,'INSUFFICIENT_CASH');
    assert.equal((await call(moveUrl,{body:{kind:'sangria',amountCents:1000,note:'Retirada'},
      cookie:readerCookie,key:randomUUID()})).status,403);
    assert.equal((await call(moveUrl,{body:{kind:'sangria',amountCents:1000,note:'Retirada'},
      cookie:managerCookie,key:randomUUID()})).status,200);
    const expectedShift=10000+expectedCashReceived+2000-1000;
    const shiftBeforeClose=(await (await call(cashUrl,{cookie:managerCookie})).json()).shifts[0];
    assert.equal(shiftBeforeClose.expectedCashCents,expectedShift);
    const countedShift=expectedShift-50,closeUrl=cashUrl+'/'+cashierId+'/close';
    const closeResult=await call(closeUrl,{body:{countedCashCents:countedShift},cookie:managerCookie});
    assert.equal(closeResult.status,200);
    const closedBody=await closeResult.json();
    assert.equal(closedBody.totals.status,'closed');
    assert.equal(closedBody.totals.differenceCents,-50);
    assert.equal((await (await call(closeUrl,{body:{countedCashCents:countedShift},cookie:managerCookie})).json()).replayed,true);
    const alteredClose=await call(closeUrl,{body:{countedCashCents:expectedShift},cookie:managerCookie});
    assert.equal(alteredClose.status,409);
    assert.equal((await alteredClose.json()).code,'CLOSE_CONFLICT');
    assert.equal((await call(moveUrl,{body:supplement,cookie:managerCookie,key:randomUUID()})).status,409);
    // A consulta SQL direta não pode expor totais de caixa a usuário sem gerência.
    const directCash=await runtime.connect();
    try{
      await directCash.query('BEGIN');
      await directCash.query("SELECT set_config('planora.tenant_id',$1,true),set_config('planora.user_id',$2,true)",
        [tenantA,reader]);
      const forbiddenTotals=await directCash.query(
        'SELECT public.food_cash_shift_totals($1,$2,$3,$4) AS totals',
        [tenantA,companyA,branchA,cashierId]);
      assert.equal(forbiddenTotals.rows[0].totals,null);
      await directCash.query('ROLLBACK');
    }finally{directCash.release();}
    assert.equal((await (await call(cashUrl,{cookie:managerCookie})).json()).shifts[0].differenceCents,-50);



    // Segurança em profundidade: leitura SQL direta dos objetos de caixa é negada.
    const cashReader=await runtime.connect();
    try{
      await cashReader.query('BEGIN');
      await cashReader.query("SELECT set_config('planora.tenant_id',$1,true),set_config('planora.user_id',$2,true)",[tenantA,reader]);
      const shiftsReader=await cashReader.query('SELECT count(*)::int AS count FROM public.food_cash_shift WHERE tenant_id=$1',[tenantA]);
      const tenderReader=await cashReader.query('SELECT count(*)::int AS count FROM public.food_cash_shift_tender WHERE tenant_id=$1',[tenantA]);
      const cashEventsReader=await cashReader.query('SELECT count(*)::int AS count FROM public.food_cash_shift_movement WHERE tenant_id=$1',[tenantA]);
      assert.equal(shiftsReader.rows[0].count,0);
      assert.equal(tenderReader.rows[0].count,0);
      assert.equal(cashEventsReader.rows[0].count,0);
      await cashReader.query('ROLLBACK');
    }finally{cashReader.release();}
    // Reservas: bloqueio por intervalo, idempotência, limite da mesa e trilha de eventos.
    const bookingsUrl=branchUrl+'/reservations';
    const startDate=new Date(Date.now()+3*24*3600000);
    startDate.setUTCHours(18,0,0,0);
    const endDate=new Date(startDate.getTime()+90*60000);
    const startsAt=startDate.toISOString(),endsAt=endDate.toISOString();
    const bookingInput={tableId,customerName:'Cliente Reserva',phone:'11999998888',
      partySize:3,startsAt,endsAt,notes:'Mesa de aniversário'};
    assert.equal((await call(bookingsUrl)).status,401);
    assert.equal((await call(bookingsUrl,{cookie:readerCookie})).status,403);
    assert.equal((await call(bookingsUrl,{body:bookingInput,cookie:readerCookie,key:randomUUID()})).status,403);
    assert.equal((await call(bookingsUrl,{body:bookingInput,cookie:managerCookie,key:randomUUID(),
      requestOrigin:'https://evil.example'})).status,403);
    const reservationKey=randomUUID();
    const firstBooking=await call(bookingsUrl,{body:bookingInput,cookie:managerCookie,key:reservationKey});
    assert.equal(firstBooking.status,200);
    const createdBooking=await firstBooking.json();
    assert.equal(createdBooking.status,'booked');
    assert.equal(createdBooking.revision,1);
    const repeatedBooking=await call(bookingsUrl,{body:bookingInput,cookie:managerCookie,key:reservationKey});
    assert.equal(repeatedBooking.status,200);
    assert.equal((await repeatedBooking.json()).replayed,true);
    const conflictBooking=await call(bookingsUrl,{body:bookingInput,cookie:managerCookie,key:randomUUID()});
    assert.equal(conflictBooking.status,409);
    assert.equal((await conflictBooking.json()).code,'RESERVATION_CONFLICT');
    const changedReplay=await call(bookingsUrl,{body:{...bookingInput,partySize:2},cookie:managerCookie,key:reservationKey});
    assert.equal(changedReplay.status,409);
    assert.equal((await changedReplay.json()).code,'IDEMPOTENCY_CONFLICT');
    const exceedsCapacity=await call(bookingsUrl,{body:{...bookingInput,partySize:5},
      cookie:managerCookie,key:randomUUID()});
    assert.equal(exceedsCapacity.status,409);
    assert.equal((await exceedsCapacity.json()).code,'CAPACITY_EXCEEDED');
    const adjacentStart=endDate.toISOString(),adjacentEnd=new Date(endDate.getTime()+60*60000).toISOString();
    const nextBooking=await call(bookingsUrl,{body:{...bookingInput,startsAt:adjacentStart,
      endsAt:adjacentEnd,customerName:'Cliente Seguinte'},cookie:managerCookie,key:randomUUID()});
    assert.equal(nextBooking.status,200,'Intervalo adjacente não é sobreposição');
    const nextBookingId=(await nextBooking.json()).id;
    const from=startsAt.slice(0,10);
    const calendarResponse=await call(bookingsUrl+'?from='+from+'&days=14',{cookie:managerCookie});
    assert.equal(calendarResponse.status,200);
    const calendar=await calendarResponse.json();
    assert.equal(calendar.canManage,true);
    assert.equal(calendar.timezone,'America/Sao_Paulo');
    assert.ok(calendar.reservations.some(item=>item.id===createdBooking.id));
    assert.ok(calendar.reservations.some(item=>item.id===nextBookingId));
    assert.equal((await call(bookingsUrl+'?from=2026-02-31&days=14',{cookie:managerCookie})).status,400);
    const conflictMove=await call(bookingsUrl+'/'+nextBookingId+'/reschedule',{body:{
      tableId,startsAt,endsAt,expectedRevision:1},cookie:managerCookie});
    assert.equal(conflictMove.status,409);
    assert.equal((await conflictMove.json()).code,'RESERVATION_CONFLICT');
    const cancelUrl=bookingsUrl+'/'+createdBooking.id+'/transition';
    const cancelBooking=await call(cancelUrl,{body:{status:'cancelled',expectedRevision:1},cookie:managerCookie});
    assert.equal(cancelBooking.status,200);
    assert.equal((await cancelBooking.json()).revision,2);
    assert.equal((await (await call(cancelUrl,{body:{status:'cancelled',expectedRevision:1},
      cookie:managerCookie})).json()).replayed,true);
    const moveBooking=await call(bookingsUrl+'/'+nextBookingId+'/reschedule',{body:{
      tableId,startsAt,endsAt,expectedRevision:1},cookie:managerCookie});
    assert.equal(moveBooking.status,200,'Cancelamento libera horário antes ocupado');
    assert.equal((await moveBooking.json()).revision,2);
    const staleBooking=await call(bookingsUrl+'/'+nextBookingId+'/transition',{body:{
      status:'completed',expectedRevision:1},cookie:managerCookie});
    assert.equal(staleBooking.status,409);
    assert.equal((await staleBooking.json()).code,'REVISION_CONFLICT');
    assert.equal((await call(bookingsUrl+'/'+nextBookingId+'/transition',{body:{
      status:'completed',expectedRevision:2},cookie:managerCookie})).status,200);
    const history=(await owner.query(
      'SELECT kind FROM public.food_reservation_event WHERE tenant_id=$1 AND reservation_id=$2 ORDER BY at',
      [tenantA,nextBookingId])).rows.map(x=>x.kind);
    assert.deepEqual(history,['booked','rescheduled','completed']);
    // Corrida de duas recepções tentando confirmar a mesma mesa e horário.
    const raceStart=new Date(startDate.getTime()+4*60*60000).toISOString();
    const raceEnd=new Date(startDate.getTime()+5*60*60000).toISOString();
    const makeRace=(customerName)=>call(bookingsUrl,{body:{
      ...bookingInput,startsAt:raceStart,endsAt:raceEnd,customerName
    },cookie:managerCookie,key:randomUUID()});
    const race=await Promise.all([makeRace('Recepção A'),makeRace('Recepção B')]);
    assert.deepEqual(race.map(x=>x.status).sort((a,b)=>a-b),[200,409],
      'Duas reservas concorrentes não podem ocupar a mesma mesa no mesmo intervalo');
    const accepted=(await owner.query("SELECT count(*)::int AS count FROM public.food_reservation WHERE tenant_id=$1 AND table_id=$2 AND starts_at=$3::timestamptz AND status='booked'",
      [tenantA,tableId,raceStart])).rows[0].count;
    assert.equal(accepted,1,'Deve existir um único registro ativo depois da corrida');
    const branchLeak=await call('/api/tenant-contexts/'+tenantA+'/companies/'+companyA+
      '/branches/'+branchB+'/food/reservations?from='+from+'&days=14',{cookie:managerCookie});
    assert.equal(branchLeak.status,404,'Gestor sem escopo em outra filial não consulta reservas');
    const leakedReader=await runtime.connect();
    try{
      await leakedReader.query('BEGIN');
      await leakedReader.query("SELECT set_config('planora.tenant_id',$1,true),set_config('planora.user_id',$2,true)",[tenantA,reader]);
      const leaked=await leakedReader.query('SELECT count(*)::int AS count FROM public.food_reservation WHERE tenant_id=$1',[tenantA]);
      const events=await leakedReader.query('SELECT count(*)::int AS count FROM public.food_reservation_event WHERE tenant_id=$1',[tenantA]);
      assert.equal(leaked.rows[0].count,0,'SQL runtime não revela nomes e telefones das reservas');
      assert.equal(events.rows[0].count,0,'SQL runtime não revela eventos pessoais');
      await leakedReader.query('ROLLBACK');
    }finally{leakedReader.release();}

    const directWaiter=await runtime.connect();
    try{
      await directWaiter.query('BEGIN');
      await directWaiter.query("SELECT set_config('planora.tenant_id',$1,true),set_config('planora.user_id',$2,true)",
        [tenantA,reader]);
      const forbidden=await directWaiter.query(
        'SELECT public.food_close_session_by_items($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb) AS result',
        [tenantA,companyA,branchA,byItemsTable,byItemsSession,
          JSON.stringify(portions),JSON.stringify(allocations)]);
      assert.equal(forbidden.rows[0].result.error,'forbidden',
        'Função SECURITY DEFINER não pode permitir ao garçom fechar uma conta');
      await directWaiter.query('ROLLBACK');
    }finally{directWaiter.release();}








    // Segunda prioridade: recibos parciais com estorno, saldo exato e fechamento atômico.
    const partialTable=randomUUID(),partialProduct=randomUUID();
    const partialTableUrl=branchUrl+'/tables/'+partialTable+'/session';
    await owner.query("INSERT INTO public.food_product(tenant_id,company_id,branch_id,id,name,description,category,price_cents,created_by,request_key) VALUES($1,$2,$3,$4,'Combo Parcelado','Venda de teste','Outros',2500,$5,$6)",
      [tenantA,companyA,branchA,partialProduct,manager,randomUUID()]);
    await owner.query("INSERT INTO public.food_table(tenant_id,company_id,branch_id,id,name,area,capacity,created_by,request_key) VALUES($1,$2,$3,$4,'Mesa Parcelas','Salao',2,$5,$6)",
      [tenantA,companyA,branchA,partialTable,manager,randomUUID()]);
    const partialOpened=await call(partialTableUrl,{body:{partySize:2,notes:''},
      cookie:managerCookie,key:randomUUID()});
    assert.equal(partialOpened.status,201);
    const partialSession=(await partialOpened.json()).session.id;
    const partialUrl=partialTableUrl+'/partial-receipts';
    assert.equal((await call(partialUrl+'?sessionId='+partialSession)).status,401);
    assert.equal((await call(partialUrl+'?sessionId='+partialSession,{cookie:readerCookie})).status,403);
    assert.equal((await call(partialUrl+'?sessionId='+partialSession+'&extraneous=1',{cookie:managerCookie})).status,400);
    const earlyPartial=await call(partialUrl,{body:{sessionId:partialSession,method:'pix',amountCents:200},
      cookie:managerCookie,key:randomUUID()});
    assert.equal(earlyPartial.status,409,'Recebimento parcial exige conta congelada');

    assert.equal((await call(partialTableUrl+'/items',{body:{productId:partialProduct,quantity:2,notes:''},
      cookie:managerCookie,key:randomUUID()})).status,201);
    assert.equal((await call(partialTableUrl+'/send',{body:{},cookie:managerCookie})).status,200);
    const partialBill=await call(partialTableUrl+'/request-bill',{body:{},cookie:managerCookie});
    assert.equal(partialBill.status,200);
    const quotePartial=await partialBill.json();
    assert.ok(quotePartial.totalCents>500);
    const initialStatus=await call(partialUrl+'?sessionId='+partialSession,{cookie:managerCookie});
    assert.equal(initialStatus.status,200);
    assert.deepEqual((await initialStatus.json()).receipts,[]);

    const firstKey=randomUUID(),firstPayment={sessionId:partialSession,method:'pix',amountCents:200};
    const firstReceived=await call(partialUrl,{body:firstPayment,cookie:managerCookie,key:firstKey});
    assert.equal(firstReceived.status,200);
    const firstReceipt=await firstReceived.json();
    assert.equal(firstReceipt.state,'awaiting_bill');
    assert.equal(firstReceipt.remainingCents,quotePartial.totalCents-200);
    assert.equal((await (await call(partialUrl,{body:firstPayment,cookie:managerCookie,key:firstKey})).json()).replayed,true);
    const changedFirst=await call(partialUrl,{body:{...firstPayment,amountCents:201},cookie:managerCookie,key:firstKey});
    assert.equal(changedFirst.status,409,'Chave de recebimento não pode ser reaproveitada com outro valor');
    assert.equal((await changedFirst.json()).code,'IDEMPOTENCY_CONFLICT');
    const closeWithPartial=await call(partialTableUrl+'/close',{body:{sessionId:partialSession,method:'cash'},cookie:managerCookie});
    assert.equal(closeWithPartial.status,409,'Proibido registrar valor integral quando já existe uma parcela');
    assert.equal((await closeWithPartial.json()).code,'PARTIAL_PAYMENT_EXISTS');
    const waiveWithPartial=await call(partialTableUrl+'/service-fee',
      {body:{waived:true},cookie:managerCookie});
    assert.equal(waiveWithPartial.status,409,'Valor congelado após receber uma parcela');
    const reversalUrl=partialUrl+'/'+firstReceipt.id+'/reverse';
    assert.equal((await call(reversalUrl,{body:{sessionId:partialSession,reason:'curto'},
      cookie:managerCookie})).status,400);
    assert.equal((await call(reversalUrl,{body:{sessionId:partialSession,reason:'Devolvi o Pix para o cliente'},
      cookie:readerCookie})).status,403);
    const firstReversed=await call(reversalUrl,{body:{sessionId:partialSession,
      reason:'Devolvi o Pix para o cliente'},cookie:managerCookie});
    assert.equal(firstReversed.status,200);
    assert.equal((await firstReversed.json()).remainingCents,quotePartial.totalCents);
    assert.equal((await (await call(reversalUrl,{body:{sessionId:partialSession,
      reason:'Devolvi o Pix para o cliente'},cookie:managerCookie})).json()).replayed,true);
    const conflictReversal=await call(reversalUrl,{body:{sessionId:partialSession,
      reason:'Justificativa diferente agora'},cookie:managerCookie});
    assert.equal(conflictReversal.status,409);
    assert.equal((await conflictReversal.json()).code,'REVERSAL_CONFLICT');
    const statusAfterReturn=(await (await call(partialUrl+'?sessionId='+partialSession,
      {cookie:managerCookie})).json());
    assert.equal(statusAfterReturn.paidCents,0);
    assert.equal(statusAfterReturn.receipts.length,1);
    assert.equal(statusAfterReturn.receipts[0].reversalReason,'Devolvi o Pix para o cliente');

    // Cash shift: registro na entrada, movimento de estorno na devolução,
    // sem receita em duplicidade quando a última parcela fecha a conta.
    const priorShifts=(await (await call(cashUrl,{cookie:managerCookie})).json()).shifts;
    let partialCashShift=priorShifts.find(x=>x.status==='open');
    if(!partialCashShift){
      const openedNew=await call(cashUrl,{body:{openingCashCents:5000},
        cookie:managerCookie,key:randomUUID()});
      assert.equal(openedNew.status,200);
      partialCashShift=(await (await call(cashUrl,{cookie:managerCookie})).json()).shifts.find(x=>x.status==='open');
    }
    assert.ok(partialCashShift);
    const baselineCash=partialCashShift.recordedCashCents;
    const baselineRefund=partialCashShift.refundCents;
    const cashFirst=await call(partialUrl,{body:{sessionId:partialSession,
      method:'cash',amountCents:300},cookie:managerCookie,key:randomUUID()});
    assert.equal(cashFirst.status,200);
    const cashFirstId=(await cashFirst.json()).id;
    const shiftAfterPartial=(await (await call(cashUrl,{cookie:managerCookie})).json()).shifts
      .find(x=>x.id===partialCashShift.id);
    assert.equal(shiftAfterPartial.recordedCashCents,baselineCash+300);
    const cashReturn=await call(partialUrl+'/'+cashFirstId+'/reverse',
      {body:{sessionId:partialSession,reason:'Dinheiro devolvido com autorização do caixa'},
       cookie:managerCookie});
    assert.equal(cashReturn.status,200);
    const shiftAfterReturn=(await (await call(cashUrl,{cookie:managerCookie})).json()).shifts
      .find(x=>x.id===partialCashShift.id);
    assert.equal(shiftAfterReturn.refundCents,baselineRefund+300);
    assert.equal(shiftAfterReturn.expectedCashCents,partialCashShift.expectedCashCents);
    const receiptCashCount=(await owner.query("SELECT count(*)::int AS n FROM public.food_cash_shift_tender WHERE tenant_id=$1 AND source_kind='partial' AND source_id=$2",
      [tenantA,cashFirstId])).rows[0].n;
    assert.equal(receiptCashCount,1,'Estorno não apaga a entrada original de dinheiro');

    // Quitação: somente o saldo exato, com uma linha consolidada para relatórios.
    const installmentA=await call(partialUrl,{body:{sessionId:partialSession,
      method:'cash',amountCents:400},cookie:managerCookie,key:randomUUID()});
    assert.equal(installmentA.status,200);
    const installmentB=await call(partialUrl,{body:{sessionId:partialSession,
      method:'pix',amountCents:quotePartial.totalCents-400},cookie:managerCookie,key:randomUUID()});
    assert.equal(installmentB.status,200);
    const closePartial=await installmentB.json();
    assert.equal(closePartial.state,'closed');
    assert.equal(closePartial.remainingCents,0);
    const dbPayment=(await owner.query('SELECT method,amount_cents,partial_installments FROM public.food_payment WHERE tenant_id=$1 AND session_id=$2',
      [tenantA,partialSession])).rows;
    assert.equal(dbPayment.length,1,'Apenas um pagamento consolidado');
    assert.equal(dbPayment[0].method,'mixed');
    assert.equal(dbPayment[0].partial_installments,true);
    assert.equal(Number(dbPayment[0].amount_cents),quotePartial.totalCents);
    const recordedParts=(await owner.query('SELECT method,amount_cents FROM public.food_payment_split WHERE tenant_id=$1 AND payment_id=(SELECT id FROM public.food_payment WHERE tenant_id=$1 AND session_id=$2) ORDER BY ordinal',
      [tenantA,partialSession])).rows;
    assert.deepEqual(recordedParts.map(x=>x.method),['cash','pix']);
    const shiftAfterClose=(await (await call(cashUrl,{cookie:managerCookie})).json()).shifts
      .find(x=>x.id===partialCashShift.id);
    assert.equal(shiftAfterClose.recordedCashCents,baselineCash+300+400,
      'Fechamento consolidado não lança novamente as parcelas em dinheiro');
    assert.equal((await call(partialUrl+'/'+(await installmentA.json()).id+'/reverse',
      {body:{sessionId:partialSession,reason:'Tentativa pós-quitação proibida'},
       cookie:managerCookie})).status,409,'Conta fechada exige outro fluxo para devolução posterior');
    // Dois caixas enviam, ao mesmo tempo, o saldo integral da mesma mesa:
    // apenas UMA operação pode concluir e liberar a mesa.
    const raceTable=randomUUID(),raceUrl=branchUrl+'/tables/'+raceTable+'/session';
    await owner.query("INSERT INTO public.food_table(tenant_id,company_id,branch_id,id,name,area,capacity,created_by,request_key) VALUES($1,$2,$3,$4,'Mesa Concorrente','Salao',2,$5,$6)",
      [tenantA,companyA,branchA,raceTable,manager,randomUUID()]);
    const openedRace=await call(raceUrl,{body:{partySize:2,notes:''},
      cookie:managerCookie,key:randomUUID()});
    assert.equal(openedRace.status,201);
    const raceSession=(await openedRace.json()).session.id;
    assert.equal((await call(raceUrl+'/items',{body:{productId:partialProduct,quantity:1,notes:''},
      cookie:managerCookie,key:randomUUID()})).status,201);
    assert.equal((await call(raceUrl+'/send',{body:{},cookie:managerCookie})).status,200);
    const raceBill=await call(raceUrl+'/request-bill',{body:{},cookie:managerCookie});
    assert.equal(raceBill.status,200);
    const totalRace=(await raceBill.json()).totalCents;
    const raceReceipts=raceUrl+'/partial-receipts';
    const racePayments=await Promise.all([0,1].map(()=>call(raceReceipts,{body:{
      sessionId:raceSession,method:'pix',amountCents:totalRace},
      cookie:managerCookie,key:randomUUID()})));
    assert.deepEqual(racePayments.map(x=>x.status).sort((a,b)=>a-b),[200,409],
      'Dois recebimentos concorrentes do valor integral não podem fechar duas vezes');
    const raceSaved=(await owner.query('SELECT count(*)::int AS n FROM public.food_session_partial_receipt WHERE tenant_id=$1 AND session_id=$2',
      [tenantA,raceSession])).rows[0].n;
    assert.equal(raceSaved,1);
    assert.equal((await owner.query('SELECT count(*)::int AS n FROM public.food_payment WHERE tenant_id=$1 AND session_id=$2',
      [tenantA,raceSession])).rows[0].n,1);
    // A política RLS também bloqueia SELECT direto por um perfil de garçom.
    const restrictedSql=await runtime.connect();
    try{
      await restrictedSql.query('BEGIN');
      await restrictedSql.query("SELECT set_config('planora.tenant_id',$1,true),set_config('planora.user_id',$2,true)",[tenantA,reader]);
      assert.equal((await restrictedSql.query('SELECT count(*)::int AS n FROM public.food_session_partial_receipt WHERE tenant_id=$1',[tenantA])).rows[0].n,0);
      assert.equal((await restrictedSql.query('SELECT count(*)::int AS n FROM public.food_partial_receipt_event WHERE tenant_id=$1',[tenantA])).rows[0].n,0);
      await restrictedSql.query('ROLLBACK');
    }finally{restrictedSql.release();}

    const waiterDirectPartial=await runtime.connect();
    try{
      await waiterDirectPartial.query('BEGIN');
      await waiterDirectPartial.query("SELECT set_config('planora.tenant_id',$1,true),set_config('planora.user_id',$2,true)",
        [tenantA,reader]);
      const forbidden=await waiterDirectPartial.query(
       'SELECT public.food_record_partial_receipt($1,$2,$3,$4,$5,$6,$7,$8) AS result',
        [tenantA,companyA,branchA,partialTable,partialSession,'cash',200,randomUUID()]);
      assert.equal(forbidden.rows[0].result.error,'forbidden');
      await waiterDirectPartial.query('ROLLBACK');
    }finally{waiterDirectPartial.release();}

  } finally { await cleanup(); }
});
