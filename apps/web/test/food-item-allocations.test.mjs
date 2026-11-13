import {test} from 'node:test';
import assert from 'node:assert/strict';
import {payerCounts,assignPayerQuantity,itemAllocations} from '../src/food-item-allocations.mjs';
const item={id:'item-1',quantity:3};
test('divide três unidades da mesma linha entre três pessoas sem duplicar itens',()=>{
  let state={};
  assert.deepEqual(payerCounts(state,item.id,3,3),[3,0,0]);
  state=assignPayerQuantity(state,item.id,3,3,2,1);
  assert.deepEqual(payerCounts(state,item.id,3,3),[2,1,0]);
  state=assignPayerQuantity(state,item.id,3,3,3,1);
  assert.deepEqual(payerCounts(state,item.id,3,3),[1,1,1]);
  assert.deepEqual(itemAllocations([item],state,3),[
    {itemId:'item-1',payer:1,quantity:1},
    {itemId:'item-1',payer:2,quantity:1},
    {itemId:'item-1',payer:3,quantity:1}
  ]);
});
test('redução de pagantes devolve quantidades residuais à primeira pessoa',()=>{
  let state=assignPayerQuantity({},item.id,3,3,2,1);
  state=assignPayerQuantity(state,item.id,3,3,3,2);
  assert.deepEqual(payerCounts(state,item.id,3,3),[0,1,2]);
  assert.deepEqual(payerCounts(state,item.id,3,2),[2,1]);
  state=assignPayerQuantity(state,item.id,3,2,1,3);
  assert.deepEqual(payerCounts(state,item.id,3,2),[3,0]);
});
test('valida inteiro positivo e limita a 200 alocações pela API',()=>{
  assert.deepEqual(assignPayerQuantity({},item.id,3,2,1,-1),{});
  assert.deepEqual(assignPayerQuantity({},item.id,3,2,1,4),{});
  assert.deepEqual(assignPayerQuantity({},item.id,3,2,4,2),{});
  assert.equal(itemAllocations([item],{},1),null);
  const lines=Array.from({length:100},(_,i)=>({id:String(i),quantity:2}));
  assert.equal(itemAllocations(lines,{},2).length,100);
  assert.equal(itemAllocations(lines,{},31),null);
});
