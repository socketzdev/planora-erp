import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePassword, validateName } from '../src/validation.mjs';

test('validates minimum length and rejects whitespace-only passwords', () => {
  assert.equal(validatePassword('short'), false);
  assert.equal(validatePassword('        '), false);
  assert.equal(validatePassword('senha123'), true);
});
test('rejects empty names and accepts a trimmed real name', () => {
  assert.equal(validateName('   '), false);
  assert.equal(validateName(' Joana '), true);
});
test('invitation password requires letters and numbers', async () => {
  const { validateInvitePassword } = await import('../src/validation.mjs');
  assert.equal(validateInvitePassword('abcdefgh'), false);
  assert.equal(validateInvitePassword('12345678'), false);
  assert.equal(validateInvitePassword('senha123'), true);
});
