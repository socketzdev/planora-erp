import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLoginPhone } from '../src/phone-login.mjs';
test('form phone input normalizes E.164, rejects ambiguous or hostile input',()=>{
  assert.equal(normalizeLoginPhone('+55 (16) 99999-9999'),'+5516999999999');
  for (const value of ['16999999999','00441234567890','user@domain.test','+123','+55<script>','']) assert.equal(normalizeLoginPhone(value),null);
});
