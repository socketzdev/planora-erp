import test from 'node:test';
import assert from 'node:assert/strict';
import { FoodPrintError, validPrintJob, getFoodPrintJobs, confirmFoodPrintJob } from '../src/food-print-jobs-api.mjs';

const company={tenantId:'tenant-a',id:'company-a'};
const base='/api/tenant-contexts/tenant-a/companies/company-a/branches/branch-a/food/print-jobs';
const job={
  id:'job-a',sessionId:'session-a',tableId:'table-a',createdAt:'2026-11-12T12:00:00Z',createdBy:'owner-a',
  payload:{sessionId:'session-a',tableId:'table-a',tableName:'Mesa 01',tableArea:'Salão',openedBy:'owner-a',
    items:[{id:'item-a',name:'Pizza',quantity:2,notes:'sem cebola'}]}
};
const reply=(body,status=200)=>({ok:status<400,status,json:async()=>body});
const recorder=(response)=>{
  const calls=[];
  const fetcher=async (url,options)=>{calls.push({url,options});return response;};
  return {calls,fetcher};
};

test('valida snapshot operacional sem depender do estado atual da mesa',()=>{
  assert.equal(validPrintJob(job),true);
  assert.equal(validPrintJob({...job,payload:{...job.payload,sessionId:'session-b'}}),false);
  assert.equal(validPrintJob({...job,payload:{...job.payload,items:[]}}),false);
  assert.equal(validPrintJob({...job,payload:{...job.payload,items:[{...job.payload.items[0],quantity:0}]}}),false);
});
test('lista comandas pendentes com credenciais, sem cache e na unidade correta',async()=>{
  const {fetcher,calls}=recorder(reply({jobs:[job],pendingCount:1}));
  const result=await getFoodPrintJobs(fetcher,company,'branch-a');
  assert.deepEqual(result,{jobs:[job],pendingCount:1});
  assert.equal(calls[0].url,base);
  assert.equal(calls[0].options.credentials,'include');
  assert.equal(calls[0].options.cache,'no-store');
});
test('rejeita resposta malformada e contadores incoerentes',async()=>{
  for(const bad of [{jobs:[job],pendingCount:0},{jobs:[],pendingCount:-1},{jobs:[{...job,id:null}],pendingCount:1},{pendingCount:1}]) {
    const {fetcher}=recorder(reply(bad));
    await assert.rejects(getFoodPrintJobs(fetcher,company,'branch-a'),error=>error.code==='INVALID_RESPONSE');
  }
});
test('não mascara bloqueio do backend para contas sem permissão',async()=>{
  const {fetcher}=recorder(reply({code:'FORBIDDEN'},403));
  await assert.rejects(getFoodPrintJobs(fetcher,company,'branch-a'),error=>error instanceof FoodPrintError&&error.status===403&&error.code==='FORBIDDEN');
});
test('confirma apenas após ação explícita do operador, com payload vazio',async()=>{
  const {fetcher,calls}=recorder(reply({state:'confirmed',replayed:false}));
  assert.deepEqual(await confirmFoodPrintJob(fetcher,company,'branch-a','job-a'),{state:'confirmed',replayed:false});
  assert.equal(calls[0].url,`${base}/job-a/confirm`);
  assert.equal(calls[0].options.method,'POST');
  assert.equal(calls[0].options.body,'{}');
});
test('confirmação repetida retorna replay sem novo efeito',async()=>{
  const {fetcher}=recorder(reply({state:'confirmed',replayed:true}));
  assert.equal((await confirmFoodPrintJob(fetcher,company,'branch-a','job-a')).replayed,true);
});
test('recusa confirmação sem identificador e retorno inconsistente',async()=>{
  const {fetcher,calls}=recorder(reply({state:'confirmed',replayed:'true'}));
  await assert.rejects(confirmFoodPrintJob(fetcher,company,'branch-a',''),error=>error.code==='INVALID_PRINT_JOB');
  assert.equal(calls.length,0);
  await assert.rejects(confirmFoodPrintJob(fetcher,company,'branch-a','job-a'),error=>error.code==='INVALID_RESPONSE');
});
