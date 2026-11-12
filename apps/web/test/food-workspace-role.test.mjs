import test from 'node:test';
import assert from 'node:assert/strict';
import {getFoodWorkspaceRole} from '../src/food-workspace-role.mjs';
const company={tenantId:'tenant',id:'company'};
test('perfil Food só aceita papéis aprovados pelo backend e cache desativado',async()=>{
  let url,opts;
  const waiter=await getFoodWorkspaceRole(async(u,o)=>{url=u;opts=o;return{ok:true,status:200,json:async()=>({role:'waiter'})}},company);
  assert.equal(waiter,'waiter');assert.ok(url.endsWith('/food/workspace'));
  assert.deepEqual({cache:opts.cache,credentials:opts.credentials},{cache:'no-store',credentials:'include'});
  await assert.rejects(getFoodWorkspaceRole(async()=>({ok:true,status:200,json:async()=>({role:'admin'})}),company),error=>error.code==='INVALID_RESPONSE');
  await assert.rejects(getFoodWorkspaceRole(async()=>({ok:false,status:403,json:async()=>({code:'FORBIDDEN'})}),company),error=>error.status===403);
});
