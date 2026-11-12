import {test} from 'node:test';import assert from 'node:assert/strict';
import {buildTicketBatch,selectTicketItems} from '../src/food-ticket-batch.mjs';
const items=[
  {id:'old',state:'delivered',name:'Pizza antiga'},
  {id:'cancel',state:'cancelled',name:'Cancelado'},
  {id:'draft',state:'draft',name:'Rascunho'},
  {id:'new1',state:'sent',name:'Nova pizza'},
  {id:'new2',state:'sent',name:'Nova bebida'},
];
test('ticket de produção só inclui itens confirmados do lote atual',()=>{
  assert.deepEqual(buildTicketBatch(['new1','new2'],items,2),['new1','new2']);
  assert.deepEqual(selectTicketItems(items,['new1','new2']).map(x=>x.id),['new1','new2']);
  assert.deepEqual(selectTicketItems(items).map(x=>x.id),['old','new1','new2']);
});
test('não inventa o lote se outros dispositivos enviaram itens ao mesmo tempo',()=>{
  assert.equal(buildTicketBatch(['new1'],items,2),null);
  assert.equal(buildTicketBatch(['new1','new2'],items,3),null);
  assert.equal(buildTicketBatch(['new1','new1'],items,1),null);
  assert.equal(buildTicketBatch(['new1','new2'],[{id:'new1',state:'sent'},{id:'new1',state:'sent'}],2),null);
  assert.equal(buildTicketBatch(['draft'],items,1),null);
  assert.equal(buildTicketBatch([],items,0),null);
});
