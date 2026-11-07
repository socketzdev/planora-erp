import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';

const adminUrl=new URL(process.env.TEST_MIGRATION_DATABASE_URL || '');
const workerUrl=new URL(process.env.TEST_PROVISION_DATABASE_URL || '');
for (const [url,user] of [[adminUrl,'planora_migration'],[workerUrl,'planora_worker']]) {
  if (!['postgres:','postgresql:'].includes(url.protocol) || !['127.0.0.1','localhost','[::1]'].includes(url.hostname) || url.pathname!=='/planora_test' || url.username!==user || url.search || url.hash) throw new Error('Teste exige banco local isolado planora_test.');
}
if (adminUrl.hostname!==workerUrl.hostname || (adminUrl.port || '5432')!==(workerUrl.port || '5432')) throw new Error('Papéis devem estar no mesmo banco.');

test('fila de provisionamento é transacional, isolada, retomável e não ativa tenant incompleto', async () => {
  const admin=new pg.Client({connectionString:adminUrl.toString()});
  const workerA=new pg.Client({connectionString:workerUrl.toString()});
  const workerB=new pg.Client({connectionString:workerUrl.toString()});
  await Promise.all([admin.connect(),workerA.connect(),workerB.connect()]);
  const tenants=[];
  async function company(status='pending') {
    const tenant=randomUUID(), id=randomUUID(); tenants.push(tenant);
    await admin.query('INSERT INTO public.tenant (id,name,status) VALUES ($1,$2,$3)',[tenant,`Teste ${tenant}`,status]);
    await admin.query('INSERT INTO public.company (tenant_id,id,name) VALUES ($1,$2,$3)',[tenant,id,'Empresa sintética']);
    await admin.query(`INSERT INTO public.company_profile (tenant_id,company_id,email,country,timezone,currency,locale,ecosystem_id,segment_name)
      VALUES ($1,$2,'empresa@example.test','BR','America/Sao_Paulo','BRL','pt-BR','food','Pizzarias')`,[tenant,id]);
    return {tenant,id};
  }
  try {
    await assert.rejects(workerA.query('SELECT * FROM public.company_profile'),error=>error.code==='42501');
    await assert.rejects(workerA.query('SELECT * FROM public.platform_provision_job'),error=>error.code==='42501');
    try {
      await admin.query('GRANT SELECT (email) ON public.company_profile TO planora_worker');
      await assert.rejects(workerA.query('SELECT * FROM public.provision_claim($1)',[randomUUID()]),error=>error.code==='42501');
    } finally { await admin.query('REVOKE SELECT (email) ON public.company_profile FROM planora_worker'); }
    const pending=await company();
    const active=await company('active');
    assert.equal((await admin.query('SELECT count(*)::integer AS n FROM public.platform_provision_job WHERE tenant_id=$1',[active.tenant])).rows[0].n,0);
    const jobs=await admin.query('SELECT id,state,attempts FROM public.platform_provision_job WHERE tenant_id=$1',[pending.tenant]);
    assert.equal(jobs.rowCount,1); assert.equal(jobs.rows[0].state,'queued'); assert.equal(jobs.rows[0].attempts,0);
    const [first,second]=await Promise.all([workerA.query('SELECT * FROM public.provision_claim($1)',[randomUUID()]),workerB.query('SELECT * FROM public.provision_claim($1)',[randomUUID()])]);
    assert.deepEqual([first.rowCount,second.rowCount].sort(),[0,1]);
    const claimed=(first.rowCount ? first : second).rows[0], client=first.rowCount ? workerA : workerB;
    assert.equal(claimed.job_id,jobs.rows[0].id);
    await assert.rejects(client.query('SELECT public.provision_validate($1,$2)',[claimed.job_id,randomUUID()]),error=>error.code==='42501');
    const outcome=await client.query('SELECT public.provision_validate($1,$2) AS outcome',[claimed.job_id,claimed.lease_token]);
    assert.equal(outcome.rows[0].outcome,'blocked');
    await assert.rejects(client.query('SELECT public.provision_validate($1,$2)',[claimed.job_id,claimed.lease_token]),error=>error.code==='42501');
    const state=(await admin.query('SELECT j.state,j.blocked_reason,t.status FROM public.platform_provision_job j JOIN public.tenant t ON t.id=j.tenant_id WHERE j.id=$1',[claimed.job_id])).rows[0];
    assert.deepEqual(state,{state:'blocked',blocked_reason:'OWNER_AND_PLAN_REQUIRED',status:'pending'});
    const steps=await admin.query('SELECT step,state FROM public.platform_provision_step WHERE job_id=$1 ORDER BY position',[claimed.job_id]);
    assert.deepEqual(steps.rows,[{step:'validate',state:'completed'},{step:'owner',state:'waiting'},{step:'plan',state:'waiting'},{step:'activate',state:'waiting'}]);
    const retryCompany=await company();
    const lease=(await workerA.query('SELECT * FROM public.provision_claim($1)',[randomUUID()])).rows[0];
    assert.equal(lease.tenant_id,retryCompany.tenant);
    await admin.query("UPDATE public.platform_provision_job SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",[lease.job_id]);
    assert.equal((await workerB.query('SELECT * FROM public.provision_claim($1)',[randomUUID()])).rowCount,0);
    const waiting=(await admin.query('SELECT state,next_attempt_at>clock_timestamp() AS backoff FROM public.platform_provision_job WHERE id=$1',[lease.job_id])).rows[0];
    assert.deepEqual(waiting,{state:'retry_wait',backoff:true});
    await admin.query("UPDATE public.platform_provision_job SET next_attempt_at=clock_timestamp()-interval '1 second' WHERE id=$1",[lease.job_id]);
    const retried=(await workerB.query('SELECT * FROM public.provision_claim($1)',[randomUUID()])).rows[0];
    assert.equal(retried.job_id,lease.job_id); assert.notEqual(retried.lease_token,lease.lease_token);
    await assert.rejects(workerA.query('SELECT public.provision_validate($1,$2)',[lease.job_id,lease.lease_token]),error=>error.code==='42501');
    assert.equal((await workerB.query('SELECT public.provision_validate($1,$2) AS outcome',[retried.job_id,retried.lease_token])).rows[0].outcome,'blocked');
    const lockedCompany=await company();
    const lockedLease=(await workerA.query('SELECT * FROM public.provision_claim($1)',[randomUUID()])).rows[0];
    assert.equal(lockedLease.tenant_id,lockedCompany.tenant);
    const independent=await company();
    await admin.query("UPDATE public.platform_provision_job SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",[lockedLease.job_id]);
    await admin.query('BEGIN');
    try {
      await admin.query('SELECT id FROM public.platform_provision_job WHERE id=$1 FOR UPDATE',[lockedLease.job_id]);
      const free=(await workerB.query('SELECT * FROM public.provision_claim($1)',[randomUUID()])).rows[0];
      assert.equal(free.tenant_id,independent.tenant);
      assert.equal((await workerB.query('SELECT public.provision_validate($1,$2) AS outcome',[free.job_id,free.lease_token])).rows[0].outcome,'blocked');
    } finally { await admin.query('ROLLBACK'); }
    const timeoutCompany=await company();
    const timeoutLease=(await workerA.query('SELECT * FROM public.provision_claim($1)',[randomUUID()])).rows[0];
    assert.equal(timeoutLease.tenant_id,timeoutCompany.tenant);
    await admin.query("UPDATE public.platform_provision_job SET lease_expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=$1",[timeoutLease.job_id]);
    await admin.query('BEGIN');
    try {
      await admin.query('SELECT id FROM public.platform_provision_job WHERE id=$1 FOR UPDATE',[timeoutLease.job_id]);
      const waiting=workerA.query('SELECT public.provision_validate($1,$2)',[timeoutLease.job_id,timeoutLease.lease_token]).then(()=>null,error=>error);
      await delay(800);
      await admin.query('COMMIT');
      assert.equal((await waiting)?.code,'42501');
    } catch (error) { await admin.query('ROLLBACK').catch(()=>{}); throw error; }
    const automatic=await company();
    const child=spawn(process.execPath,['dist/provisioning/worker.js'],{env:{...process.env,PROVISION_DATABASE_URL:workerUrl.toString(),PROVISION_WORKER_INTERVAL_MS:'250'},stdio:['ignore','pipe','pipe']});
    let output=''; child.stdout.on('data',chunk=>{output+=chunk.toString();}); child.stderr.on('data',chunk=>{output+=chunk.toString();});
    try {
      let finished=false;
      for (let i=0;i<60;i++) {
        if (child.exitCode!==null) throw new Error('Trabalhador não permaneceu ativo.');
        const row=(await admin.query('SELECT state FROM public.platform_provision_job WHERE tenant_id=$1',[automatic.tenant])).rows[0];
        if (row.state==='blocked') {finished=true;break;}
        await delay(100);
      }
      assert.equal(finished,true);
      assert.equal((await admin.query('SELECT status FROM public.tenant WHERE id=$1',[automatic.tenant])).rows[0].status,'pending');
      assert.equal(output.includes('empresa@example.test'),false);
      assert.equal(output.includes('local_worker_only'),false);
    } finally { if (child.exitCode===null) { child.kill('SIGTERM'); await new Promise(resolve=>child.once('exit',resolve)); } }
  } finally {
    await admin.query('DELETE FROM public.tenant WHERE id=ANY($1::uuid[])',[tenants]).catch(()=>{});
    await Promise.all([admin.end(),workerA.end(),workerB.end()]);
  }
});

test('trabalhador encerra quando o papel recebe privilégios indevidos', async () => {
  const admin=new pg.Client({connectionString:adminUrl.toString()}); await admin.connect();
  let child;
  try {
    await admin.query('GRANT SELECT (email) ON public.company_profile TO planora_worker');
    child=spawn(process.execPath,['dist/provisioning/worker.js'],{env:{...process.env,PROVISION_DATABASE_URL:workerUrl.toString(),PROVISION_WORKER_INTERVAL_MS:'250'},stdio:'ignore'});
    const exited=new Promise(resolve=>child.once('exit',code=>resolve(code)));
    const result=await Promise.race([exited,delay(2500).then(()=>null)]);
    if (result===null) { child.kill('SIGTERM'); await exited; }
    assert.notEqual(result,null);
    assert.notEqual(result,0);
  } finally {
    if (child && child.exitCode===null) child.kill('SIGTERM');
    await admin.query('REVOKE SELECT (email) ON public.company_profile FROM planora_worker');
    await admin.end();
  }
});

test('trabalhador encerra se a credencial é inválida', async () => {
  const invalid=new URL(workerUrl); invalid.password='credencial-invalida-de-teste';
  const child=spawn(process.execPath,['dist/provisioning/worker.js'],{env:{...process.env,PROVISION_DATABASE_URL:invalid.toString(),PROVISION_WORKER_INTERVAL_MS:'250'},stdio:'ignore'});
  const exited=new Promise(resolve=>child.once('exit',code=>resolve(code)));
  const result=await Promise.race([exited,delay(2500).then(()=>null)]);
  if (result===null) { child.kill('SIGTERM'); await exited; }
  assert.notEqual(result,null);
  assert.notEqual(result,0);
});
