import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanVerificationCode, pasteVerificationCode } from '../src/verification-code.mjs';

test('o código aceita apenas seis dígitos', () => {
  assert.equal(cleanVerificationCode('12a 34-567'), '123456');
  assert.equal(cleanVerificationCode('abc'), '');
});

test('colar um código completo substitui o conteúdo, mesmo com separadores', () => {
  assert.deepEqual(pasteVerificationCode('12', '654 321', 2, 2), { value: '654321', start: 6, end: 6 });
  assert.deepEqual(pasteVerificationCode('123456', '987654', 6, 6), { value: '987654', start: 6, end: 6 });
});

test('colar parte de um código respeita a seleção e o limite', () => {
  assert.deepEqual(pasteVerificationCode('12456', '3', 2, 2), { value: '123456', start: 3, end: 3 });
  assert.deepEqual(pasteVerificationCode('123456', '98', 1, 3), { value: '198456', start: 3, end: 3 });
  assert.deepEqual(pasteVerificationCode('123456', '9', 0, 2), { value: '93456', start: 1, end: 1 });
  assert.deepEqual(pasteVerificationCode('123456', 'sem números', 0, 6), { value: '123456', start: 0, end: 6 });
  assert.deepEqual(pasteVerificationCode('123456', '9', 0, 0), { value: '123456', start: 0, end: 0 });
  assert.deepEqual(pasteVerificationCode('12345', '99', 1, 1), { value: '192345', start: 2, end: 2 });
});
