import test from 'node:test';
import assert from 'node:assert/strict';
import {splitCents} from '../src/food-split-cents.mjs';

test('divide valores em centavos preservando o total sem flutuação',()=>{
  assert.deepEqual(splitCents(100,3),[34,33,33]);
  assert.deepEqual(splitCents(101,3),[34,34,33]);
  assert.deepEqual(splitCents(10329,3),[3443,3443,3443]);
  assert.deepEqual(splitCents(5,5),[1,1,1,1,1]);
  assert.deepEqual(splitCents(1,2),[1,0]);
  assert.deepEqual(splitCents(0,2),[0,0]);
  assert.equal(splitCents(10_000_000_000,30).reduce((a,b)=>a+b,0),10_000_000_000);
});
test('rejeita valores e divisores não representáveis em centavos inteiros',()=>{
  for(const total of [-1,1.5,Number.NaN,Number.MAX_SAFE_INTEGER,10_000_000_001])
    assert.throws(()=>splitCents(total,2),RangeError);
  for(const people of [0,1.5,31,-2])
    assert.throws(()=>splitCents(100,people),RangeError);
});
