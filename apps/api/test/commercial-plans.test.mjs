import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validatePlan} from '../dist/platform/commercial-plans.js';
const example={id:null,code:'planora-food-plus',name:'Food Plus',description:'PDV e restaurante',
  priceCents:10990,billingPeriod:'monthly',state:'draft',expectedVersion:0};
test('plano comercial exige valores e campos explícitos, sem preço float',()=>{
  assert.deepEqual(validatePlan(example),example);
  for(const invalid of [
    {...example,priceCents:-1},{...example,priceCents:1.5},
    {...example,priceCents:100000001},{...example,code:'../../admin'},
    {...example,name:'<bad>\n'},{...example,id:'outra-coisa'},
    {...example,expectedVersion:3},{...example,billingPeriod:'weekly'},
    {...example,state:'active'},{...example,extra:'x'},
  ]) assert.equal(validatePlan(invalid),null);
  assert.deepEqual(validatePlan({...example,id:'AAABBBBB-CCCC-DDDD-EEEE-FFFFFFFFFFFF',expectedVersion:2}).id,
    'aaabbbbb-cccc-dddd-eeee-ffffffffffff');
});
