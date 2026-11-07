import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { Pool } from 'pg';
import { provisionWorkerConfig } from './config';

async function main(): Promise<void> {
  const config=provisionWorkerConfig(process.env.PROVISION_DATABASE_URL,process.env.PROVISION_WORKER_INTERVAL_MS);
  if (!config) throw new Error('Configuração do trabalhador de provisionamento inválida.');
  const pool=new Pool({connectionString:config.connectionString,connectionTimeoutMillis:3000,max:1,statement_timeout:5000});
  pool.on('error',()=>console.error('Conexão do trabalhador indisponível.'));
  const stop=new AbortController();
  process.once('SIGINT',()=>stop.abort()); process.once('SIGTERM',()=>stop.abort());
  const workerId=randomUUID();
  try {
    while (!stop.signal.aborted) {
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
