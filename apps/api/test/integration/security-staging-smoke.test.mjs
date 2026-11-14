import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {runStagingSmoke,stagingSmokeConfig} from '../../../../scripts/security-staging-smoke.mjs';

const origin='http://127.0.0.1:19924';
const webOrigin='http://127.0.0.1:5173';
const id='00000000-0000-4000-8000-000000000001';
const food='/api/tenant-contexts/'+id+'/companies/'+id+'/branches/'+id+'/food';

test('HTTP acceptance: unauthenticated Finance/Food/Platform reads denied and hostile-origin writes rejected', {timeout:30000}, async()=>{
  const db=process.env.TEST_DATABASE_URL;
  const identity=process.env.TEST_IDENTITY_DATABASE_URL;
  if(!db||!identity)throw Error('STAGING_TEST_DB_REQUIRED');
  for(const [url,role] of [[db,'planora_runtime'],[identity,'planora_identity']]){
    const value=new URL(url);
    if(value.hostname!=='127.0.0.1'||value.pathname!=='/planora_test'||value.username!==role
       ||value.search||value.hash)throw Error('ISOLATED_TEST_DB_REQUIRED');
  }
  const env={...process.env,
    PORT:'19924',DATABASE_URL:db,IDENTITY_DATABASE_URL:identity,
    BETTER_AUTH_URL:origin,WEB_ORIGIN:webOrigin,
    BETTER_AUTH_SECRET:'test-only-secret-at-least-thirty-two-characters',
    NODE_ENV:'test'
  };
  const server=spawn(process.execPath,['dist/main.js'],{env,stdio:'ignore'});
  try{
    let online=false;
    for(let n=0;n<80;n++){
      if(server.exitCode!==null)throw Error('SECURITY_API_EXITED_EARLY');
      try{const health=await fetch(origin+'/health',{signal:AbortSignal.timeout(500)});
        if(health.status===200){online=true;break;}
      }catch{}
      await delay(100);
    }
    assert.equal(online,true,'local isolated API must be ready');
    const report=await runStagingSmoke(stagingSmokeConfig({
      PLANORA_STAGING_URL:origin+'/',
      PLANORA_STAGING_EXPECTED_HOST:'127.0.0.1',
      PLANORA_STAGING_ACK:'isolated-staging-synthetic-only'
    }));
    assert.equal(report.passed,true,JSON.stringify(report.checks.filter(x=>!x.passed)));

    // These operations are never submitted with a legitimate origin.
    // 403 must occur before the body can mutate the isolated database.
    const forbidden=[
      '/api/platform/companies',
      '/api/platform/verify-mfa',
      '/api/platform/sessions/'+id+'/revoke',
      '/api/invitations/invalid/accept',
      '/api/auth/two-factor/enable',
      food+'/tables',
      food+'/customers',
      food+'/stock',
      food+'/pos/sales',
      food+'/cash-shifts',
      food+'/deliveries',
      food+'/reservations',
      food+'/print-jobs/'+id+'/dispatch',
      food+'/ai/chat'
    ];
    for(const path of forbidden){
      const result=await fetch(origin+path,{
        method:'POST',headers:{origin:'https://attacker.example.invalid','content-type':'application/json'},
        body:'{}',redirect:'error',signal:AbortSignal.timeout(3000)
      });
      assert.equal(result.status,403,'CSRF origin reject on '+path);
      await result.body?.cancel();
    }
  }finally{
    server.kill();
  }
});
