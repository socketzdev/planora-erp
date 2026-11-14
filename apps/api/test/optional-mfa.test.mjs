import test from 'node:test';
import assert from 'node:assert/strict';
import {optionalMfaEligible,limitedPlatformPermissions,createOptionalMfaProof,readOptionalMfaProof,optionalMfaCookieName} from '../dist/auth/optional-mfa.js';
const f={enabled:false,secret:null,verified:null,grant_id:'grant',mfa_generation:'gen-1',role_state:'[]',
 permissions:['platform.overview.read','platform.catalog.read','platform.access.read','platform.companies.create','platform.sessions.manage']};
const session={session:{id:'session-abc'},user:{id:'user-abc'}};
const secret='test-secret-for-optional-mfa-at-least-32-bytes';
test('optional MFA is only for unenrolled accounts and returns strict read-only allowlist',()=>{
 assert.equal(optionalMfaEligible(f),true);
 assert.equal(optionalMfaEligible({...f,enabled:true,verified:true,secret:'enabled'}),false);
 assert.equal(optionalMfaEligible({...f,enabled:true,verified:false}),false);
 assert.equal(optionalMfaEligible({...f,enabled:false,verified:true}),false);
 assert.equal(optionalMfaEligible(null),false);
 assert.deepEqual(limitedPlatformPermissions(f.permissions),['platform.overview.read','platform.catalog.read','platform.access.read']);
});
test('explicit optional skip expires, binds actor/session/role/generation, fails closed on tampering',()=>{
 const now=1780000000000;
 const token=createOptionalMfaProof(session,f,secret,now);
 const cookie=optionalMfaCookieName+'='+token;
 assert.equal(readOptionalMfaProof(cookie,session,f,secret,now),now+3600000);
 assert.equal(readOptionalMfaProof(cookie,session,f,secret,now+3600000),null);
 assert.equal(readOptionalMfaProof(cookie,session,f,secret,now-1),null);
 assert.equal(readOptionalMfaProof(cookie,{...session,session:{id:'other-session'}},f,secret,now),null);
 assert.equal(readOptionalMfaProof(cookie,{...session,user:{id:'another-user'}},f,secret,now),null);
 assert.equal(readOptionalMfaProof(cookie,session,{...f,grant_id:'different'},secret,now),null);
 assert.equal(readOptionalMfaProof(cookie,session,{...f,mfa_generation:'changed'},secret,now),null);
 assert.equal(readOptionalMfaProof(cookie,session,{...f,role_state:'[1]'},secret,now),null);
 assert.equal(readOptionalMfaProof(cookie,session,{...f,enabled:true,verified:true,secret:'set'},secret,now),null);
 assert.equal(readOptionalMfaProof(cookie,session,f,secret+'tampered',now),null);
 assert.equal(readOptionalMfaProof(cookie+'; '+cookie,session,f,secret,now),null);
 assert.equal(readOptionalMfaProof(cookie.slice(0,-1)+(cookie.endsWith('A')?'B':'A'),session,f,secret,now),null);
 assert.throws(()=>createOptionalMfaProof(session,{...f,enabled:true,verified:true},secret,now));
});
