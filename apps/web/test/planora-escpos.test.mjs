import test from 'node:test';
import assert from 'node:assert/strict';
import {renderEscPos,validatePrintRequest} from '../../../scripts/planora-escpos.mjs';
import {parseConfig,createPrintAgent} from '../../../scripts/planora-print-agent.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {once} from 'node:events';
const id='11111111-1111-4111-8111-111111111111',sid='22222222-2222-4222-8222-222222222222';
const request={jobId:id,attemptId:sid,paperSize:'58',job:{id,sessionId:sid,payload:{
  sessionId:sid,tableName:'Mesa 01',tableArea:'Salao',items:[{id,quantity:2,name:'Pizza Calabresa',notes:'Sem cebola'}]}}};
const env={PLANORA_PRINT_TARGET:'127.0.0.1',PLANORA_PRINT_ORIGIN:'http://127.0.0.1:4177',PLANORA_PRINT_SECRET:'local-secret-long-enough-for-tests-0000'};
test('ESC/POS 58 e 80 mm não injeta comandos a partir da descrição',()=>{
  assert.equal(validatePrintRequest(request),true);
  const b=renderEscPos(request);
  assert.deepEqual([...b.subarray(0,2)],[27,64]);
  assert.deepEqual([...b.subarray(-4)],[29,86,66,0]);
  assert.match(b.toString('ascii'),/Pizza Calabresa/);
  const danger={...request,job:{...request.job,payload:{...request.job.payload,items:[{...request.job.payload.items[0],name:'Bad\x1b@'}]}}};
  assert.equal(validatePrintRequest(danger),false);
  assert.throws(()=>renderEscPos(danger),TypeError);
  const long={...request,paperSize:'80',job:{...request.job,payload:{...request.job.payload,tableName:'Mesa '+ 'X'.repeat(50)}}};
  assert.equal(validatePrintRequest(long),true);
  assert.ok(renderEscPos(long).length>0);
});
test('configuração exige IPv4 privado, origem exata, segredo e portas válidas',()=>{
  assert.equal(parseConfig(env).port,9100);
  for(const target of ['8.8.8.8','printer.example.com','169.254.1.1']){
    assert.throws(()=>parseConfig({...env,PLANORA_PRINT_TARGET:target}));
  }
  assert.throws(()=>parseConfig({...env,PLANORA_PRINT_SECRET:'123'}));
});
test('agente rejeita requisições sem origem/token, não repete tentativa e não confirma papel',async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'planora-print-'));
  let sends=0;
  const config={...parseConfig(env),stateDir:dir};
  const app=createPrintAgent(config,{sender:async()=>{sends++;}});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  const port=app.address().port,url='http://127.0.0.1:'+port+'/print';
  const send=(key,origin,attemptId=sid)=>fetch(url,{method:'POST',
    headers:{origin,'x-planora-print-key':key,'content-type':'application/json'},
    body:JSON.stringify({...request,attemptId})});
  try{
    assert.equal((await send(env.PLANORA_PRINT_SECRET,'http://evil.test')).status,403);
    assert.equal((await send('wrong',env.PLANORA_PRINT_ORIGIN)).status,401);
    const first=await send(env.PLANORA_PRINT_SECRET,env.PLANORA_PRINT_ORIGIN);
    assert.equal(first.status,200);
    assert.deepEqual(await first.json(),{state:'sent_to_socket',physicalConfirmed:false});
    assert.equal((await send(env.PLANORA_PRINT_SECRET,env.PLANORA_PRINT_ORIGIN)).status,409);
    assert.equal(sends,1);
  }finally{await new Promise(resolve=>app.close(resolve));await rm(dir,{recursive:true,force:true});}
});

test('agente encerra uploads lentos antes de reservar uma via',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'planora-print-slow-'));
 let sends=0;
 const app=createPrintAgent({...parseConfig(env),stateDir:dir},
   {sender:async()=>{sends++;},bodyTimeoutMs:80});
 await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
 const port=app.address().port;
 const client=net.createConnection({host:'127.0.0.1',port});
 try{
  await once(client,'connect');
  client.write('POST /print HTTP/1.1\r\nHost: 127.0.0.1:'+port+
   '\r\nOrigin: '+env.PLANORA_PRINT_ORIGIN+
   '\r\nx-planora-print-key: '+env.PLANORA_PRINT_SECRET+
   '\r\nContent-Type: application/json\r\nContent-Length: 500\r\n\r\n{');
  await Promise.race([new Promise(resolve=>{client.once('close',resolve);client.once('error',resolve);}),new Promise((_,reject)=>setTimeout(()=>reject(Error('slow upload not closed')),2000))]);
  assert.equal(sends,0);
 }finally{client.destroy();await new Promise(resolve=>app.close(resolve));await rm(dir,{recursive:true,force:true});}
});
