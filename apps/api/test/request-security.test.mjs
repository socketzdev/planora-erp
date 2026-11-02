import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientIp } from '../dist/auth/request-security.js';

test('aceita IP encaminhado apenas do proxy configurado', () => {
  assert.equal(clientIp('127.0.0.1', '203.0.113.7', undefined), '127.0.0.1');
  assert.equal(clientIp('127.0.0.1', '203.0.113.7', '127.0.0.1'), '203.0.113.7');
  assert.equal(clientIp('127.0.0.2', '203.0.113.7', '127.0.0.1'), '127.0.0.2');
  assert.equal(clientIp('127.0.0.1', '203.0.113.7, 127.0.0.1', '127.0.0.1'), '');
  assert.equal(clientIp('127.0.0.1', undefined, '127.0.0.1'), '');
});
