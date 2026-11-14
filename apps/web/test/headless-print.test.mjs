import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';
import {parseHeadlessConfig,processHeadlessJob} from '../../../scripts/planora-headless-print.mjs';
const id='44444444-4444-4444-8444-444444444444';
const sessionId='55555555-5555-4555-8555-555555555555';
const itemId='66666666-6666-4666-8666-666666666666';
const env={PLANORA_PRINT_API_URL:'https://planora.example/',PLANORA_PRINT_DEVICE_TOKEN:'a'.repeat(64),
 PLANORA_PRINT_TARGET:'192.168.1.20',PLANORA_PRINT_PAPER_SIZE:'80'};
const job={id,sessionId,tableId:'77777777-7777-4777-8777-777777777777',
 payload:{sessionId,tableName:'Mesa 01',tableArea:'Salão',items:[{id:itemId,name:'Pizza',quantity:1,notes:''}]}};
test('daemon exige HTTPS externo, token de 256 bits e impressora LAN',()=>{
 assert.equal(parseHeadlessConfig(env).port,9100);
 assert.throws(()=>parseHeadlessConfig({...env,PLANORA_PRINT_API_URL:'http://planora.example/'}),/INVALID_API_URL/);
 assert.throws(()=>parseHeadlessConfig({...env,PLANORA_PRINT_DEVICE_TOKEN:'fraco'}),/INVALID_PRINT_DEVICE_TOKEN/);
 assert.throws(()=>parseHeadlessConfig({...env,PLANORA_PRINT_TARGET:'8.8.8.8'}),/INVALID_PRINT_CONFIG/);
});
test('reclama antes de enviar, só reporta socket e não confirma papel',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'planora-print-test-'));
 try{
  const calls=[];let sent=0;const fetcher=async(url,options)=>{
   calls.push({url:String(url),body:options.body?JSON.parse(options.body):null,token:options.headers.authorization});
   return {ok:true,status:200,json:async()=>({state:String(url).endsWith('/claim')?'claimed':'sent_to_socket',replayed:false})};
  };
  const result=await processHeadlessJob({...parseHeadlessConfig(env),stateDir:dir},job,
   {fetcher,sender:async(_config,bytes)=>{assert.ok(bytes.length>20);sent++;}});
  assert.equal(sent,1);
  assert.deepEqual(calls.map(x=>x.url.split('/').at(-1)),['claim','report']);
  assert.equal(result.state,'sent_to_socket');
  assert.equal(result.physicalConfirmed,false);
  assert.ok(calls.every(x=>x.token==='Bearer '+env.PLANORA_PRINT_DEVICE_TOKEN));
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('falha de socket nunca reimprime; reporta UNKNOWN',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'planora-print-test-'));
 try{
  let printed=0;const states=[];
  const fetcher=async(url,options)=>{
   if(options.body&&String(url).endsWith('/report'))states.push(JSON.parse(options.body).state);
   return {ok:true,status:200,json:async()=>({state:String(url).endsWith('/claim')?'claimed':'unknown',replayed:false})};
  };
  const result=await processHeadlessJob({...parseHeadlessConfig(env),stateDir:dir},job,
    {fetcher,sender:async()=>{printed++;throw Error('TIMEOUT');}});
  assert.equal(printed,1);
  assert.equal(result.state,'unknown');
  assert.deepEqual(states,['unknown']);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('bloqueio de claim NÃO aciona o socket ESC/POS e não faz retry',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'planora-print-claim-test-'));
 try{
  let sends=0,calls=0;
  const fetcher=async()=>{calls++;return {ok:false,status:409,json:async()=>({code:'ALREADY_DISPATCHED'})};};
  await assert.rejects(processHeadlessJob({...parseHeadlessConfig(env),stateDir:dir},job,
   {fetcher,sender:async()=>{sends++;}}),/DEVICE_API_ERROR_409/);
  assert.equal(calls,1);assert.equal(sends,0);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('falha de reporte pós-envio preserva envio único, nunca reenvia sozinha',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'planora-print-report-test-'));
 try{
  let sends=0;
  const fetcher=async(url)=>String(url).endsWith('/claim')
   ? {ok:true,status:200,json:async()=>({state:'claimed',replayed:false})}
   : {ok:false,status:503,json:async()=>({code:'UNAVAILABLE'})};
  await assert.rejects(processHeadlessJob({...parseHeadlessConfig(env),stateDir:dir},job,
   {fetcher,sender:async()=>{sends++;}}),/DEVICE_API_ERROR_503/);
  assert.equal(sends,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('configuração rejeita URL de API com credenciais e impressora pública',()=>{
 for(const bad of [
  'https://user:pass@planora.example/',
  'https://planora.example/?token=abc',
  'https://planora.example/private',
  'ftp://planora.example/',
 ])assert.throws(()=>parseHeadlessConfig({...env,PLANORA_PRINT_API_URL:bad}),/INVALID_API_URL/);
 assert.throws(()=>parseHeadlessConfig({...env,PLANORA_PRINT_TARGET:'169.254.169.254'}),/INVALID_PRINT_CONFIG/);
 assert.throws(()=>parseHeadlessConfig({...env,PLANORA_PRINT_TARGET_PORT:'0'}),/INVALID_PRINT_CONFIG/);
 assert.throws(()=>parseHeadlessConfig({...env,PLANORA_PRINT_POLL_MS:'200'}),/INVALID_PRINT_CONFIG/);
});

test('daemon não imprime payload inválido, mesmo com uma credencial configurada',async()=>{
 let called=0;
 const dir=await mkdtemp(path.join(os.tmpdir(),'planora-print-invalid-test-'));
 try{
  await assert.rejects(processHeadlessJob({...parseHeadlessConfig(env),stateDir:dir},
   {...job,payload:{...job.payload,items:[{...job.payload.items[0],quantity:-1}]}},
   {fetcher:async()=>{called++;},sender:async()=>{called++;}}),/INVALID_PRINT_JOB/);
  assert.equal(called,0);
 }finally{await rm(dir,{recursive:true,force:true});}
});
