import { test } from 'node:test';
import assert from 'node:assert/strict';
import { updateSecretInput } from '../dist/auth/secret-input.js';

test('entrada de senha recusa setas e apaga caracteres Unicode inteiros', () => {
  let state = { value: '', overflow: 0 };
  state = updateSecretInput(state, 'a😀', {});
  state = updateSecretInput(state, '\u001b[D', { name:'left' });
  assert.equal(state.value, 'a😀'); assert.equal(state.invalid, true);
  state = updateSecretInput(state, undefined, { name:'backspace' });
  assert.equal(state.value, 'a');
});
test('entrada longa não é aceita silenciosamente e pode ser corrigida', () => {
  let state = updateSecretInput({ value:'', overflow:0 }, 'a'.repeat(129), {});
  assert.equal(state.value.length, 128); assert.equal(state.overflow, 1);
  state = updateSecretInput(state, undefined, { name:'backspace' });
  assert.equal(state.value.length, 128); assert.equal(state.overflow, 0);
});

test('entrada recusa explicitamente sequências Unicode compostas e controles', () => {
  const joined = updateSecretInput({ value:'', overflow:0, invalid:false }, '👩‍💻', {});
  assert.equal(joined.invalid, true);
  const control = updateSecretInput({ value:'', overflow:0, invalid:false }, '\u0001', {});
  assert.equal(control.invalid, true);
});
test('atalhos de controle não são descartados silenciosamente', () => {
  const state = updateSecretInput({ value:'', overflow:0, invalid:false }, '\u0001', { name:'a', ctrl:true });
  assert.equal(state.invalid, true);
});
