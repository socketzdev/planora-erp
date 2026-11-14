import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientIp } from '../dist/auth/request-security.js';
import {parseInvitationBody} from '../dist/auth/invitation-http.js';

test('aceita IP encaminhado apenas do proxy configurado', () => {
  assert.equal(clientIp('127.0.0.1', '203.0.113.7', undefined), '127.0.0.1');
  assert.equal(clientIp('127.0.0.1', '203.0.113.7', '127.0.0.1'), '203.0.113.7');
  assert.equal(clientIp('127.0.0.2', '203.0.113.7', '127.0.0.1'), '127.0.0.2');
  assert.equal(clientIp('127.0.0.1', '203.0.113.7, 127.0.0.1', '127.0.0.1'), '');
  assert.equal(clientIp('127.0.0.1', undefined, '127.0.0.1'), '');
});

test('convites rejeitam JSON inválido, tipo não autorizado e corpos acima do limite',()=>{
 assert.deepEqual(parseInvitationBody('application/json','{"name":"Ana","password":"x"}'),{name:'Ana',password:'x'});
 assert.throws(()=>parseInvitationBody('text/plain','{}'));
 assert.throws(()=>parseInvitationBody('application/json','{' ));
 assert.throws(()=>parseInvitationBody('application/json','{"name":"'+ 'x'.repeat(4200) +'"}'));
});
