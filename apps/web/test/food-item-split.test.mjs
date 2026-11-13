import test from 'node:test';
import assert from 'node:assert/strict';
import {itemSplitCents} from '../src/food-item-split.mjs';
const a={id:'item1',state:'sent',unitPriceCents:6990,quantity:1};
const b={id:'item2',state:'sent',unitPriceCents:1200,quantity:2};
test('divide por itens e distribui taxa cumulativa sem perder centavos',()=>{
  const allocations=[{itemId:'item1',payer:1,quantity:1},{itemId:'item2',payer:2,quantity:2}];
  assert.deepEqual(itemSplitCents([a,b],allocations,2,9390,939),[7689,2640]);
  assert.deepEqual(itemSplitCents([a,b],allocations,2,9390,0),[6990,2400]);
});
test('um produto de duas unidades pode ser repartido entre pagantes',()=>{
  assert.deepEqual(itemSplitCents([b],[{itemId:'item2',payer:1,quantity:1},
    {itemId:'item2',payer:2,quantity:1}],2,2400,240),[1320,1320]);
});
test('impede omissões, duplicidade, centavos divergentes e pagante sem itens',()=>{
  assert.equal(itemSplitCents([a,b],[{itemId:'item1',payer:1,quantity:1}],2,9390,939),null);
  assert.equal(itemSplitCents([b],[{itemId:'item2',payer:1,quantity:1},
    {itemId:'item2',payer:1,quantity:1}],2,2400,240),null);
  assert.equal(itemSplitCents([a,b],[{itemId:'item1',payer:1,quantity:1},
    {itemId:'item2',payer:1,quantity:2}],2,9390,939),null);
  assert.equal(itemSplitCents([a,b],[{itemId:'item1',payer:1,quantity:1},
    {itemId:'item2',payer:2,quantity:2}],2,9391,939),null);
});
