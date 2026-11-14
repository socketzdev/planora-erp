import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makePasskeyProof,validPasskeyProof} from '../dist/auth/passkey-security.js';
const secret='strong-and-dedicated-test-key-over-thirty-two-chars';
const actor={userId:'user-1',sessionId:'session-1'};
test('passkey enrollment authorization is signed, session-scoped and short-lived',()=>{
  const now=1800000000000;
  const proof=makePasskeyProof(actor,secret,now);
  assert.match(proof,/^[0-9]{13}\.[A-Za-z0-9_-]{43}$/);
  assert.equal(validPasskeyProof(proof,actor,secret,now),true);
  assert.equal(validPasskeyProof(proof,actor,secret,now+299999),true);
  assert.equal(validPasskeyProof(proof,actor,secret,now+300000),false);
  assert.equal(validPasskeyProof(proof,{...actor,sessionId:'other-session'},secret,now),false);
  assert.equal(validPasskeyProof(proof,{...actor,userId:'other-user'},secret,now),false);
  assert.equal(validPasskeyProof(proof,actor,'different-secret-over-thirty-two-chars',now),false);
  assert.equal(validPasskeyProof(proof.slice(0,-1)+(proof.endsWith('A')?'B':'A'),actor,secret,now),false);
  assert.equal(validPasskeyProof('garbage',actor,secret,now),false);
  assert.equal(validPasskeyProof(null,actor,secret,now),false);
});
