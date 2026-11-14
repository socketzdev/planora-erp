import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validLocalProductionAdminDatabase} from '../dist/auth/local-production-admin.js';
import {localprodMigrationAllowed} from '../../../scripts/setup-localprod-company-key.mjs';

const url='postgresql://planora_migration:separate-migration-secret@127.0.0.1:55440/planora_localprod';
test('bootstrap of first administrator is restricted to local production database with explicit acknowledgement',()=>{
  assert.equal(validLocalProductionAdminDatabase(url,'production',
    'bootstrap-first-admin-in-isolated-localprod'),true);
  for(const [database,mode,ack] of [
    [url,'development','bootstrap-first-admin-in-isolated-localprod'],
    [url,'production',''],
    [url.replace('planora_localprod','planora_test'),'production','bootstrap-first-admin-in-isolated-localprod'],
    [url.replace('127.0.0.1','remote.example'),'production','bootstrap-first-admin-in-isolated-localprod'],
    [url.replace('planora_migration','planora_runtime'),'production','bootstrap-first-admin-in-isolated-localprod'],
    [url+'?user=planora_runtime','production','bootstrap-first-admin-in-isolated-localprod']
  ])assert.equal(validLocalProductionAdminDatabase(database,mode,ack),false);
});
test('signing-key initializer refuses test, remote and missing-ack targets',()=>{
  const env={NODE_ENV:'production',PLANORA_LOCALPROD_KEY_ACK:'initialize-new-localhost-company-key',
    MIGRATION_DATABASE_URL:url};
  assert.equal(localprodMigrationAllowed(env),true);
  assert.equal(localprodMigrationAllowed({...env,NODE_ENV:'development'}),false);
  assert.equal(localprodMigrationAllowed({...env,PLANORA_LOCALPROD_KEY_ACK:''}),false);
  assert.equal(localprodMigrationAllowed({...env,MIGRATION_DATABASE_URL:url.replace('planora_localprod','planora_test')}),false);
  assert.equal(localprodMigrationAllowed({...env,MIGRATION_DATABASE_URL:url.replace('127.0.0.1','remote.example')}),false);
});
