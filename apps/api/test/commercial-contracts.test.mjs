import {test} from 'node:test';import assert from 'node:assert/strict';
import {validateContract} from '../dist/platform/commercial-contracts.js';
const input={tenantId:'00000000-0000-0000-0000-000000000001',companyId:'00000000-0000-0000-0000-000000000002',
  planId:'00000000-0000-0000-0000-000000000003',status:'trial',trialDays:14,expectedVersion:0};
test('contratos não aceitam status, empresa, prazo ou versão adulterados',()=>{
  assert.deepEqual(validateContract(input),input);
  for(const invalid of [
    {...input,trialDays:91},{...input,trialDays:0},{...input,trialDays:0.5},{...input,status:'paid'},
    {...input,status:'manual'},{...input,tenantId:'../../user'},{...input,expectedVersion:-1},
    {...input,unexpected:1},{...input,status:'cancelled',trialDays:null,expectedVersion:0}
  ])assert.equal(validateContract(invalid),null);
  assert.deepEqual(validateContract({...input,status:'proposed',trialDays:null}),{...input,status:'proposed',trialDays:null});
});
