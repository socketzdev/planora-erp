import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluateLocalProduction} from '../../../scripts/localhost-production-preflight.mjs';

const valid=()=>({
  NODE_ENV:'production',
  PORT:'3000',
  BETTER_AUTH_URL:'https://localhost:8443',
  WEB_ORIGIN:'https://localhost:8443',
  PLANORA_TRUSTED_PROXY_IP:'127.0.0.1',
  BETTER_AUTH_SECRET:'better-auth-key-unique-and-long-enough-2026',
  PLATFORM_MFA_SECRET:'mfa-key-distinct-and-long-enough-2026',
  PLATFORM_WRITE_KEY_ID:'00000000-0000-4000-8000-000000000001',
  PLATFORM_WRITE_SECRET:Buffer.alloc(32,7).toString('base64url'),
  DATABASE_URL:'postgresql://planora_runtime:runtime-secret-1234@127.0.0.1:5432/planora_localprod',
  IDENTITY_DATABASE_URL:'postgresql://planora_identity:identity-secret-1234@127.0.0.1:5432/planora_localprod',
  PLATFORM_CONTROL_DATABASE_URL:'postgresql://planora_control:control-secret-1234@127.0.0.1:5432/planora_localprod',
});
test('local production accepts HTTPS loopback and three separated PostgreSQL roles',()=>{
  const env=valid(),report=evaluateLocalProduction(env);
  assert.equal(report.passed,true,JSON.stringify(report));
  assert.ok(report.warnings.some(w=>w.startsWith('smtp_unconfigured')));
  assert.ok(!JSON.stringify(report).includes('identity-secret-1234'));
});
test('local production rejects dangerous network/auth/credential configurations',()=>{
  const samples=[
    {NODE_ENV:'development'},
    {BETTER_AUTH_URL:'http://localhost:8443',WEB_ORIGIN:'http://localhost:8443'},
    {BETTER_AUTH_URL:'https://example.com',WEB_ORIGIN:'https://example.com'},
    {WEB_ORIGIN:'https://localhost:8444'},
    {PLANORA_TRUSTED_PROXY_IP:'0.0.0.0'},
    {NODE_TLS_REJECT_UNAUTHORIZED:'0'},
    {PORT:'8443'},
    {BETTER_AUTH_SECRET:'too-short'},
    {PLATFORM_MFA_SECRET:'better-auth-key-unique-and-long-enough-2026'},
    {PLATFORM_WRITE_SECRET:'not-a-key'},
    {MIGRATION_DATABASE_URL:'postgresql://planora_migration:secret@127.0.0.1:5432/planora_localprod'},
    {PROVISION_DATABASE_URL:'postgresql://planora_worker:secret@127.0.0.1:5432/planora_localprod'},
    {DATABASE_URL:'postgresql://planora_migration:runtime-secret-1234@127.0.0.1:5432/planora_localprod'},
    {IDENTITY_DATABASE_URL:'postgresql://planora_identity:identity-secret-1234@localhost:5432/planora_localprod'},
    {PLATFORM_CONTROL_DATABASE_URL:'postgresql://planora_control:control-secret-1234@127.0.0.1:5432/planora_test'},
    {DATABASE_URL:'postgresql://planora_runtime:runtime-secret-1234@127.0.0.1:5432/planora_localprod?user=planora_migration'},
    {IDENTITY_DATABASE_URL:'postgresql://planora_identity:runtime-secret-1234@127.0.0.1:5432/planora_localprod'},
    {PLATFORM_CONTROL_DATABASE_URL:'postgresql://planora_control:runtime-s%65cret-1234@127.0.0.1:5432/planora_localprod'}
  ];
  for(const patch of samples){
    const env={...valid(),...patch};
    const report=evaluateLocalProduction(env);
    assert.equal(report.passed,false,JSON.stringify({patch:Object.keys(patch),report}));
  }
});
test('configured SMTP removes warning, while no Gemini remains optional',()=>{
  const env={...valid(),SMTP_HOST:'localhost',SMTP_PORT:'1025',SMTP_FROM:'no-reply@example.test',
    SMTP_USER:'local',SMTP_PASSWORD:'local-not-live'};
  const result=evaluateLocalProduction(env);
  assert.equal(result.passed,true);
  assert.ok(!result.warnings.some(w=>w.startsWith('smtp_unconfigured')));
  assert.ok(result.warnings.includes('gemini_disabled'));
});
