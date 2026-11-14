import test from 'node:test';
import assert from 'node:assert/strict';
import {decimalBRLToCents} from '../src/food-partial-money.mjs';
test('parseia reais em centavos exatos sem float',()=>{
 for(const [amount,expected] of [['1',100],['0,01',1],['12,50',1250],['4.2',420],['99999999.99',9999999999]])
  assert.equal(decimalBRLToCents(amount),expected);
});
test('recusa centavos inexatos, notação exponencial e valores inválidos',()=>{
 for(const x of ['0','0,00','-1','1,999','0.001','01.','3e5','1,2,3','100000000','2 50',''])assert.equal(decimalBRLToCents(x),null);
});
