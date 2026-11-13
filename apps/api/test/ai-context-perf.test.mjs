import test from 'node:test';
import assert from 'node:assert/strict';
import {readFoodAIContext} from '../dist/ai/context.js';
import {planSkills} from '../dist/ai/skills.js';
const scope={tenantId:'00000000-0000-4000-8000-000000000001',
  companyId:'00000000-0000-4000-8000-000000000002',
  branchId:'00000000-0000-4000-8000-000000000003'};
function fakeClient(options={}){
  const queries=[];
  const client={query:async(sql,params)=>{
    const text=String(sql);queries.push({text,params});
    if(text.includes('JOIN public.branch b'))return {rows:[{
      companyName:'Pizzaria Alfa',branchName:'Centro',asOf:new Date('2026-11-13T11:00:00Z')
    }]};
    if(text.includes('GROUP BY status'))return {rows:[{status:'free',count:7},{status:'occupied',count:3}]};
    if(text.includes('FROM public.food_table')&&text.includes('ORDER BY name,id'))
      return {rows:[{name:'Mesa 01',area:'salão',status:'free'}]};
    if(text.startsWith('LOCK TABLE'))return {rows:[]};
    if(text.includes('count(*)=$3 AS safe'))return {rows:[{safe:true}]};
    if(text.includes('food_staff_assignment'))return {rows:[{waiter:false}]};
    if(text.includes('SELECT public.food_company_enabled'))return {rows:[{allowed:true}]};
    if(text.includes('FROM public.food_stock_item')&&text.includes('OVER ()'))
      return {rows:options.stock??[]};
    throw Error('unexpected query: '+text.slice(0,140));
  }};
  return {client,queries};
}
test('consulta de mesas usa uma leitura JOIN para metadados sem relaxar tenant e unidade',async()=>{
  const {client,queries}=fakeClient();
  const plan=planSkills('Quais mesas estão ocupadas?','food','waiter');
  const {snapshot,evidence}=await readFoodAIContext(client,scope,'waiter',plan);
  assert.equal(queries.length,3,'metadados antes eram três consultas separadas');
  assert.match(queries[0].text,/JOIN public.branch b/);
  assert.match(queries[0].text,/b.tenant_id=c.tenant_id AND b.company_id=c.id/);
  assert.match(queries[0].text,/c.tenant_id=\$1 AND c.id=\$2 AND b.id=\$3/);
  assert.deepEqual(queries[0].params,[scope.tenantId,scope.companyId,scope.branchId]);
  assert.equal(snapshot.company,'Pizzaria Alfa');assert.equal(snapshot.branch,'Centro');
  assert.equal(snapshot.tables.totalsByStatus.length,2);
  assert.equal(snapshot.tables.sample.length,1);
  assert.deepEqual(evidence,['Mesas: 10 no total; até 30 exibidas']);
  assert.equal('stock'in snapshot,false);assert.equal('finance'in snapshot,false);
});
test('estoque preserva total completo quando só 15 registros são mostrados',async()=>{
  const rows=Array.from({length:15},(_,i)=>({name:'Insumo '+i,unit:'un',quantity:'1',
    minQuantity:'2',totalLow:27}));
  const {client,queries}=fakeClient({stock:rows});
  const plan=planSkills('Mostre o estoque mínimo','food','manager');
  const {snapshot,evidence}=await readFoodAIContext(client,scope,'manager',plan);
  assert.equal(snapshot.stock.lowStockTotal,27);
  assert.equal(snapshot.stock.lowStockSample.length,15);
  assert.equal(snapshot.stock.lowStockSample[0].totalLow,undefined);
  assert.match(evidence.at(-1),/27 itens/);
  assert.equal(queries.filter(x=>x.text.includes('FROM public.food_stock_item')).length,1);
  assert.equal(queries.filter(x=>x.text.includes('SELECT count(*)::int AS count FROM public.food_stock_item')).length,0);
});
test('estoque vazio retorna zero, não cria amostra fictícia e rejeita contexto inexistente',async()=>{
  const {client}=fakeClient();
  const plan=planSkills('Estoque mínimo','food','manager');
  const result=await readFoodAIContext(client,scope,'manager',plan);
  assert.equal(result.snapshot.stock.lowStockTotal,0);
  assert.deepEqual(result.snapshot.stock.lowStockSample,[]);
  const denied={query:async()=>({rows:[]})};
  await assert.rejects(readFoodAIContext(denied,scope,'waiter',
    planSkills('Quais mesas estão ocupadas?','food','waiter')),e=>e.code==='NOT_FOUND');
});
