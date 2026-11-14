import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  companyProgressInterval,mayRefreshCompanyProgress,safePlatformRefresh,
  PROVISION_ACTIVE_MS,PROVISION_PENDING_MS
} from '../src/platform-auto-refresh.mjs';

const tenant=(state,tenantStatus='pending')=>({tenantStatus,provisioning:state?{state}:null});

test('company provisioning auto refresh is read-only and faster while worker is active',()=>{
  for(const state of ['queued','running','retry_wait']){
    assert.equal(companyProgressInterval(tenant(state)),PROVISION_ACTIVE_MS,state);
  }
  for(const state of ['blocked','failed','completed',null]){
    assert.equal(companyProgressInterval(tenant(state)),PROVISION_PENDING_MS,String(state));
  }
  assert.equal(companyProgressInterval(tenant('running','active')),null);
  assert.equal(companyProgressInterval(tenant('failed','suspended')),null);
  assert.equal(companyProgressInterval(null),null);
});

test('progress polling stops for hidden tabs, offline and destructive/review actions',()=>{
  const ready={visible:true,online:true,editing:false,approving:false,retrying:false,confirming:false};
  assert.equal(mayRefreshCompanyProgress(ready),true);
  for(const key of ['editing','approving','retrying','confirming']){
    assert.equal(mayRefreshCompanyProgress({...ready,[key]:true}),false,key);
  }
  assert.equal(mayRefreshCompanyProgress({...ready,visible:false}),false);
  assert.equal(mayRefreshCompanyProgress({...ready,online:false}),false);
});

test('operations auto refresh never triggers concurrent or write-time requests',()=>{
  let called=0;
  const refresh=()=>{called++};
  const ready={visible:true,online:true,inFlight:false,writing:false};
  assert.equal(safePlatformRefresh(refresh,ready),true);
  assert.equal(called,1);
  for(const key of ['inFlight','writing']){
    assert.equal(safePlatformRefresh(refresh,{...ready,[key]:true}),false,key);
  }
  assert.equal(safePlatformRefresh(refresh,{...ready,visible:false}),false);
  assert.equal(safePlatformRefresh(refresh,{...ready,online:false}),false);
  assert.equal(called,1);
});
