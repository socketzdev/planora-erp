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

test('company progress is wired to safe live API reads and preserves the last good data',async()=>{
  const {readFile}=await import('node:fs/promises');
  const details=await readFile(new URL('../src/PlatformCompanyDetails.tsx',import.meta.url),'utf8');
  assert.match(details,/companyProgressInterval\(company\)/);
  assert.match(details,/mayRefreshCompanyProgress\(/);
  assert.match(details,/window\.addEventListener\('focus',refresh\)/);
  assert.match(details,/window\.addEventListener\('online',refresh\)/);
  assert.match(details,/document\.addEventListener\('visibilitychange',refresh\)/);
  assert.match(details,/detailsInFlight\.current/);
  assert.match(details,/setSyncError\('Não foi possível sincronizar/);
  assert.match(details,/setCompany\(data\.company\)/);
  assert.match(details,/loadedIdentity\.current!==\x60\$\{viewerId\}:\$\{tenantId\}:\$\{companyId\}\x60/);
  // No writes are introduced by the automatic refresh callback.
  const polling=details.slice(details.indexOf('  // Provisionamento é executado pelo worker;'),
    details.indexOf('  useEffect(()=>{\n    const controller=new AbortController();\n    setReadiness('));
  assert.match(polling,/setRevision\(value=>value\+1\)/);
  assert.doesNotMatch(polling,/fetch\(|activateCompany\(|retryProvision\(/);
});

test('operations snapshot refresh avoids overlaps and retry dialog handles keyboard focus',async()=>{
  const {readFile}=await import('node:fs/promises');
  const operations=await readFile(new URL('../src/PlatformOperations.tsx',import.meta.url),'utf8');
  const overview=await readFile(new URL('../src/PlatformOverview.tsx',import.meta.url),'utf8');
  assert.match(operations,/safePlatformRefresh\(/);
  assert.match(operations,/inFlight:refreshInFlight\.current/);
  assert.match(operations,/writing:Boolean\(action\.current\)/);
  // Radix AlertDialog now provides the focus trap and restores the trigger.
  const radix=await readFile(new URL('../src/components/ui/alert-dialog.tsx',import.meta.url),'utf8');
  assert.match(radix,/AlertDialogPrimitive\.Content/);
  assert.match(operations,/<AlertDialog open onOpenChange=/);
  assert.match(operations,/onEscapeKeyDown=\{event=>\{if\(busyRef\.current\)event\.preventDefault\(\)/);
  assert.doesNotMatch(operations,/confirmDialogRef\.current\?\.querySelector/);
  assert.match(operations,/aria-describedby="platform-ops-confirm-description"/);
  assert.match(overview,/if\(inFlight \|\| controller\.signal\.aborted/);
  assert.match(overview,/window\.addEventListener\('online',resume\)/);
});
