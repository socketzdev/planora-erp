import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { Pool } from 'pg';
import { provisionWorkerConfig, foodEventMaintenanceConfig } from './config';

async function main(): Promise<void> {
  const config=provisionWorkerConfig(process.env.PROVISION_DATABASE_URL,process.env.PROVISION_WORKER_INTERVAL_MS);
  const maintenance=foodEventMaintenanceConfig(process.env.FOOD_EVENT_RETENTION_DAYS,process.env.FOOD_EVENT_PRUNE_INTERVAL_MS);
  if (!config||!maintenance) throw new Error('Configuração do trabalhador de provisionamento/retention inválida.');
  const pool=new Pool({connectionString:config.connectionString,connectionTimeoutMillis:3000,max:1,statement_timeout:5000});
  pool.on('error',()=>console.error('Conexão do trabalhador indisponível.'));
  const stop=new AbortController();
  process.once('SIGINT',()=>stop.abort()); process.once('SIGTERM',()=>stop.abort());
  const workerId=randomUUID();
  let nextPruneAt=0;
  let nextAgentWorkflowAt=0;
  try {
    while (!stop.signal.aborted) {
      // Recurring Agent monitors are deterministic, read-only signals.
      // The worker role may only call a bounded SECURITY DEFINER function.
      if(Date.now()>=nextAgentWorkflowAt){
        nextAgentWorkflowAt=Date.now()+60000;
        try{
          const result=await pool.query<{processed:number}>('SELECT public.food_ai_workflow_tick($1) AS processed',[12]);
          const count=result.rows[0]?.processed??0;
          if(!Number.isInteger(count)||count<0||count>12)throw Error('INVALID_WORKFLOW_TICK');
          if(count>0)console.log(JSON.stringify({event:'agent_workflow_checked',processed:count}));
        }catch{console.error('Monitor recorrente do Agent indisponível; nova tentativa em até um minuto.');}
      }

      if(Date.now()>=nextPruneAt){
        nextPruneAt=Date.now()+maintenance.intervalMs;
        try{
          const cutoff=new Date(Date.now()-maintenance.retentionDays*86400000);
          let removed=0;
          for(let batch=0;batch<4&&!stop.signal.aborted;batch++){
            const row=await pool.query<{deleted:number}>(
              'SELECT public.food_prune_branch_events($1,$2) AS deleted',
              [cutoff,maintenance.batchSize]);
            const count=row.rows[0]?.deleted??0;
            if(!Number.isInteger(count)||count<0||count>maintenance.batchSize)throw Error('INVALID_PRUNE_RESULT');
            removed+=count;
            if(count<maintenance.batchSize)break;
          }
          if(removed>0)console.log(JSON.stringify({event:'food_event_pruned',removed}));
        }catch{console.error('Limpeza do outbox Food indisponível; o trabalhador tentará novamente no próximo ciclo.');}
      }
      let found=false;
      try {
        const claim=await pool.query<{job_id:string;lease_token:string}>('SELECT * FROM public.provision_claim($1)',[workerId]);
        const job=claim.rows[0];
        if (job) {
          const result=await pool.query<{outcome:string}>('SELECT public.provision_validate($1,$2) AS outcome',[job.job_id,job.lease_token]);
          found=true;
          console.log(JSON.stringify({event:'provision_step',jobId:job.job_id,outcome:result.rows[0]?.outcome ?? 'unknown'}));
        }
      } catch (error) {
        const code=error && typeof error==='object' && 'code' in error ? error.code : '';
        const message=error instanceof Error ? error.message : '';
        if ((code==='42501' && message!=='worker access denied') || ['28P01','28000','3D000'].includes(String(code))) throw new Error('Trabalhador recusou a configuração de acesso.');
        console.error('Falha temporária no trabalhador de provisionamento.');
      }
      if (!found && !stop.signal.aborted) { try { await delay(config.intervalMs,undefined,{signal:stop.signal}); } catch { /* Shutdown interrupts the wait. */ } }
    }
  } finally { await pool.end(); }
}
void main().catch(error=>{ console.error(error instanceof Error ? error.message : 'Falha ao iniciar o trabalhador.'); process.exitCode=1; });
