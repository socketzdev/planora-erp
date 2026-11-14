// Daemon de comanda ESC/POS: funciona sem aba ou cookie do operador.
import {randomUUID} from 'node:crypto';
import {mkdir,open,writeFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
import {renderEscPos,validatePrintRequest} from './planora-escpos.mjs';
import {allowedLanIP,sendToPrinter} from './planora-print-agent.mjs';

export function parseHeadlessConfig(env){
 const baseUrl=env.PLANORA_PRINT_API_URL;
 const token=env.PLANORA_PRINT_DEVICE_TOKEN;
 const target=env.PLANORA_PRINT_TARGET;
 const targetPort=Number(env.PLANORA_PRINT_TARGET_PORT??9100);
 const paperSize=env.PLANORA_PRINT_PAPER_SIZE??'80';
 const intervalMs=Number(env.PLANORA_PRINT_POLL_MS??3000);
 const stateDir=env.PLANORA_PRINT_STATE_DIR??path.join(os.homedir(),'.local','state','planora-headless-print');
 let url;
 try{url=new URL(baseUrl);}catch{throw Error('INVALID_API_URL');}
 if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||!/^https?:$/.test(url.protocol)
   ||(url.protocol!=='https:'&&!['127.0.0.1','localhost','[::1]'].includes(url.hostname)))
   throw Error('INVALID_API_URL');
 if(!/^[0-9a-f]{64}$/.test(token??''))throw Error('INVALID_PRINT_DEVICE_TOKEN');
 if(!allowedLanIP(target??'')||!Number.isInteger(targetPort)||targetPort<1||targetPort>65535
   ||!['58','80'].includes(paperSize)||!Number.isInteger(intervalMs)||intervalMs<1000||intervalMs>60000)
   throw Error('INVALID_PRINT_CONFIG');
 return {baseUrl:url.toString(),token,target,port:targetPort,paperSize,intervalMs,stateDir};
}
function sleep(ms,signal){return new Promise(resolve=>{
 const timer=setTimeout(resolve,ms);signal?.addEventListener('abort',()=>{clearTimeout(timer);resolve();},{once:true});
});}
export async function deviceRequest(config,pathname,body,fetcher=fetch){
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),12000);
 try{
  const response=await fetcher(new URL(pathname,config.baseUrl),{
   method:body===undefined?'GET':'POST',redirect:'error',cache:'no-store',signal:controller.signal,
   headers:{authorization:'Bearer '+config.token,...(body===undefined?{}:{'content-type':'application/json'})},
   ...(body===undefined?{}:{body:JSON.stringify(body)})
  });
  if(!response.ok)throw Error(response.status===401?'DEVICE_REVOKED':'DEVICE_API_ERROR_'+response.status);
  const result=await response.json();
  if(!result||typeof result!=='object')throw Error('INVALID_DEVICE_RESPONSE');
  return result;
 }finally{clearTimeout(timeout);}
}
export async function processHeadlessJob(config,job,{fetcher=fetch,sender=sendToPrinter}={}){
 const attemptId=randomUUID();
 const request={jobId:job?.id,attemptId,paperSize:config.paperSize,job};
 if(!validatePrintRequest(request))throw Error('INVALID_PRINT_JOB');
 await mkdir(config.stateDir,{recursive:true,mode:0o700});
 const file=path.join(config.stateDir,job.id+'-'+attemptId+'.json');
 const handle=await open(file,'wx',0o600);
 try{await handle.writeFile(JSON.stringify({jobId:job.id,attemptId,state:'reserved',at:new Date().toISOString()}));await handle.sync();}
 finally{await handle.close();}
 const claim=await deviceRequest(config,'/api/print-agent/jobs/'+job.id+'/claim',{attemptId},fetcher);
 if(claim.state!=='claimed'||claim.replayed!==false)throw Error('CLAIM_CONFLICT');
 let state='unknown';
 try{
  await sender(config,renderEscPos(request));
  state='sent_to_socket';
 }catch{state='unknown';}
 await writeFile(file,JSON.stringify({jobId:job.id,attemptId,state,at:new Date().toISOString()}),{mode:0o600});
 const reported=await deviceRequest(config,'/api/print-agent/jobs/'+job.id+'/report',{attemptId,state},fetcher);
 if(reported.state!==state)throw Error('REPORT_STATE_CONFLICT');
 return {jobId:job.id,state,physicalConfirmed:false};
}
export async function runHeadless(config,{fetcher=fetch,sender=sendToPrinter,signal}={}){
 while(!signal?.aborted){
  try{
   const data=await deviceRequest(config,'/api/print-agent/jobs/next',undefined,fetcher);
   if(data.job){
    const result=await processHeadlessJob(config,data.job,{fetcher,sender});
    console.log(JSON.stringify({event:'print_dispatch',jobId:result.jobId,state:result.state,physicalConfirmed:false}));
   }
  }catch(error){
   const message=error instanceof Error?error.message:'UNKNOWN';
   if(message==='DEVICE_REVOKED'){console.error('Dispositivo revogado ou cadastro inválido.');throw Error('DEVICE_REVOKED');}
   console.error('Impressão automática indisponível ou incerta; NÃO reimprimir sem conferir a via.');
  }
  if(signal?.aborted)break;
  await sleep(config.intervalMs,signal);
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const config=parseHeadlessConfig(process.env);
 const stop=new AbortController();
 process.once('SIGTERM',()=>stop.abort());process.once('SIGINT',()=>stop.abort());
 console.log('Planora ESC/POS autônomo ativo. Conferir papel e fila regularmente.');
 void runHeadless(config,{signal:stop.signal}).catch(()=>{process.exitCode=1;});
}
