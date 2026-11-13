import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recentPlatformMfa} from '../dist/auth/platform-mfa.js';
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
