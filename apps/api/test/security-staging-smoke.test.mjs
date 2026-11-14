import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runStagingSmoke,stagingSmokeConfig} from '../../../scripts/security-staging-smoke.mjs';

const local={PLANORA_STAGING_URL:'http://127.0.0.1:19924/',PLANORA_STAGING_EXPECTED_HOST:'127.0.0.1',PLANORA_STAGING_ACK:'isolated-staging-synthetic-only'};
const goodHeaders=new Headers({
  'cache-control':'no-store',
  'x-content-type-options':'nosniff',
  'x-frame-options':'DENY',
  'referrer-policy':'no-referrer',
  'content-security-policy':"frame-ancestors 'none'; base-uri 'none'",
  'strict-transport-security':'max-age=31536000; includeSubDomains'
});

test('staging probe requires deliberate scope and refuses production-like origins',()=>{
  assert.equal(stagingSmokeConfig(local).origin,'http://127.0.0.1:19924');
  assert.throws(()=>stagingSmokeConfig({...local,PLANORA_STAGING_ACK:''}),/STAGING_TARGET_REJECTED/);
  assert.throws(()=>stagingSmokeConfig({...local,PLANORA_STAGING_EXPECTED_HOST:'localhost'}),/STAGING_TARGET_REJECTED/);
  assert.throws(()=>stagingSmokeConfig({...local,PLANORA_STAGING_URL:'https://api.example.com/'}),/STAGING_TARGET_REJECTED/);
  assert.throws(()=>stagingSmokeConfig({...local,PLANORA_STAGING_URL:'https://staging.example.com/',PLANORA_STAGING_EXPECTED_HOST:'staging.example.com',NODE_TLS_REJECT_UNAUTHORIZED:'0'}),/STAGING_TARGET_REJECTED/);
  assert.equal(stagingSmokeConfig({...local,PLANORA_STAGING_URL:'https://staging.example.com/',PLANORA_STAGING_EXPECTED_HOST:'staging.example.com'}).remote,true);
});

test('staging probe uses GET only, sends no credentials and verifies protected headers',async()=>{
  let calls=0;
  const config=stagingSmokeConfig(local);
  const report=await runStagingSmoke(config,async(url,options)=>{
    calls++;
    assert.equal(options.method,'GET');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers.authorization,undefined);
    assert.equal(options.headers.cookie,undefined);
    const path=new URL(url).pathname;
    const status=['/health','/ready','/api/auth/capabilities'].includes(path)?200:401;
    return {status,headers:goodHeaders,body:{cancel:async()=>{}}};
  });
  assert.equal(report.passed,true);
  assert.equal(calls,17);
  assert.equal(report.checks.length,17);
  assert.ok(report.checks.every(item=>item.passed));
});

test('staging probe fails on missing security headers, redirect or unexpected success',async()=>{
  const report=await runStagingSmoke(stagingSmokeConfig(local),async(url)=>{
    const path=new URL(url).pathname;
    const status=path==='/api/platform/access'?200:(['/health','/ready','/api/auth/capabilities'].includes(path)?200:401);
    return {status,headers:new Headers(),body:{cancel:async()=>{}}};
  });
  assert.equal(report.passed,false);
  assert.ok(report.checks.some(item=>item.actual===200&&item.expected===401&&!item.passed));
  assert.ok(report.checks.some(item=>!item.headersOk));
});
