import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhoneIdentifier, findVerifiedPhoneEmail } from '../dist/auth/phone-login.js';

test('E.164 phone login accepts explicit international numbers and safe separators',()=>{
  for (const [raw,expected] of [['+5516999999999','+5516999999999'],['+55 (16) 99999-9999','+5516999999999'],['+12025550123','+12025550123']])
    assert.equal(normalizePhoneIdentifier(raw),expected);
  for (const input of ['16999999999','5516999999999','+00123456789','+12','+1-2-3','+9999999999999999','+55x1699999999','+55\n1699999999','',null,42,'+'.repeat(33)])
    assert.equal(normalizePhoneIdentifier(input),null);
});
test('only verified phone queries the identity database', async()=>{
  const calls=[];
  const pool={query:async(sql,values)=>{calls.push({sql,values});return {rows:[{email:'member@example.test'}]}}};
  assert.equal(await findVerifiedPhoneEmail(pool,'not a phone'),null);
  assert.equal(calls.length,0);
  assert.equal(await findVerifiedPhoneEmail(pool,'+5516999999999'),'member@example.test');
  assert.match(calls[0].sql,/phoneNumberVerified.*true/);
  assert.deepEqual(calls[0].values,['+5516999999999']);
  assert.equal(await findVerifiedPhoneEmail({query:async()=>({rows:[]})},'+5516999999999'),null);
});
