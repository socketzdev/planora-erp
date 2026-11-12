import test from 'node:test';import assert from 'node:assert/strict';
import {validWaiterMutation} from '../dist/food/staff.js';
test('gestão de garçons aceita somente email e ação explícita',()=>{
  assert.equal(validWaiterMutation({email:'garcom@example.test',enabled:true}),true);
  for(const value of [{email:'a',enabled:true},{email:'garcom@example.test',enabled:'yes'},
    {email:'garcom@example.test',enabled:true,role:'admin'},
    {email:'garcom@example.test',enabled:true,companyId:'forged'},null,[],
    {email:'garcom@example.test\r\nBcc:evil',enabled:true}])assert.equal(validWaiterMutation(value),false);
});
