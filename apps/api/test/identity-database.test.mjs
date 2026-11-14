import {test} from 'node:test';
import assert from 'node:assert/strict';
import {identityDatabaseUrlAllowed} from '../dist/auth/identity-database.js';
const runtime='postgresql://planora_runtime:runtime-pass@127.0.0.1:5432/planora_dev?sslmode=require';
const good='postgresql://planora_identity:identity-pass@127.0.0.1:5432/planora_dev?sslmode=require';
test('identity access must use a separate login on exactly the same DB with distinct secrets',()=>{
 assert.equal(identityDatabaseUrlAllowed(runtime,good),true);
 for(const bad of [
  runtime,good.replace('planora_identity','planora_migration'),good.replace('identity-pass','runtime-pass'),good.replace('identity-pass','runtim%65-pass'),
  good.replace('/planora_dev','/other'),good.replace('127.0.0.1','other.example'),
  good.replace('sslmode=require','sslmode=disable'),good+'#abc',
  good+'&user=planora_migration',good+'&options=-c%20role%3Dplanora_migration'
 ])assert.equal(identityDatabaseUrlAllowed(runtime,bad),false,bad.replace(/:[^:@]+@/,'@'));
 assert.equal(identityDatabaseUrlAllowed(runtime+'#frag',good),false);
});
