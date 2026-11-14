import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recentPlatformMfa,parsePlatformMfaCode} from '../dist/auth/platform-mfa.js';
const lifetime=15*60*1000;
const stepup=2*60*1000;
test('ativação crítica exige autenticação TOTP fresca, não apenas cookie MFA comum',()=>{
  const now=Date.now();
  assert.equal(recentPlatformMfa(now+lifetime,now),true);
  assert.equal(recentPlatformMfa(now+lifetime-stepup,now),true);
  assert.equal(recentPlatformMfa(now+lifetime-stepup-1,now),false);
  assert.equal(recentPlatformMfa(now+lifetime+1,now),false);
  assert.equal(recentPlatformMfa(now-1,now),false);
  assert.equal(recentPlatformMfa(Number.NaN,now),false);
  assert.equal(recentPlatformMfa(Infinity,now),false);
});

test('MFA step-up rejects oversized, malformed and non-JSON request bodies',()=>{
 assert.equal(parsePlatformMfaCode('application/json','{"code":"123456"}'),'123456');
 assert.equal(parsePlatformMfaCode('text/plain','{"code":"123456"}'),null);
 assert.equal(parsePlatformMfaCode('application/json','{"code":"12345"}'),null);
 assert.equal(parsePlatformMfaCode('application/json','{"code":"123456","ignored":"'+ 'x'.repeat(1024) +'"}'),null);
 assert.equal(parsePlatformMfaCode('application/json','[]'),null);
 assert.equal(parsePlatformMfaCode('application/json','{'),null);
});
