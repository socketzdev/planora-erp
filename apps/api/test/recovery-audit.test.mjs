import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {newAuditEvent,signAudit,verifyAudit,sha256,validAuditEvent} from '../../../scripts/planora-audit-format.mjs';
import {acceptAuditBody,auditSinkConfig} from '../../../scripts/planora-audit-sink.mjs';
import {recoveryConfig,postRecoveryAudit,executeRecovery} from '../../../scripts/planora-mfa-recovery.mjs';

const secret='test-external-audit-secret-is-distinct-and-over-32-bytes';
const role='planora_recovery_a',target=randomUUID(),caseId=randomUUID(),evidenceHash=sha256('signed-identity-ticket');
const expiry=new Date(Date.now()+10*60_000).toISOString();
const event=()=>newAuditEvent({action:'approval_requested',caseId,role,targetId:target,evidenceHash,state:'attempt'});
test('external audit envelope includes hashes, no raw user identifiers, and requires correct HMAC',()=>{
 const record=event(),raw=JSON.stringify(record),sig=signAudit(secret,raw);
 assert.equal(verifyAudit(secret,raw,sig).digest,sha256(raw));
 assert.equal(validAuditEvent(record),true);
 assert.equal(raw.includes(target),false);
 assert.equal(raw.includes('email'),false);
 assert.throws(()=>verifyAudit(secret,raw.replace('approval_requested','approval_result'),sig),/INVALID_SIGNATURE/);
 assert.throws(()=>verifyAudit(secret,raw,'0'.repeat(64)),/INVALID_SIGNATURE/);
 assert.equal(validAuditEvent({...record,at:new Date(Date.now()-3600_000).toISOString()}),false);
 assert.equal(validAuditEvent({...record,extra:'secret'}),false);
 assert.throws(()=>signAudit('too-short',raw),/INVALID_AUDIT_SECRET/);
});
test('independent collector keeps immutable event IDs and returns verified digest',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'planora-security-audit-'));
 try{
  const record=event(),raw=JSON.stringify(record),signature=signAudit(secret,raw);
  const config={root:dir,secret};
  assert.deepEqual(await acceptAuditBody(config,raw,signature),{digest:sha256(raw),alreadyStored:false});
  assert.deepEqual(await acceptAuditBody(config,raw,signature),{digest:sha256(raw),alreadyStored:true});
  assert.equal(await readFile(join(dir,record.eventId+'.json'),'utf8'),raw);
  const collision=JSON.stringify({...record,at:new Date(Date.now()+1000).toISOString()});
  await assert.rejects(acceptAuditBody(config,collision,signAudit(secret,collision)),/AUDIT_EVENT_CONFLICT/);
  await assert.rejects(acceptAuditBody(config,raw,'0'.repeat(64)),/INVALID_SIGNATURE/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('recovery validates credentials, expiry, remote TLS, and explicit production approval',()=>{
 const inputs=['approve',caseId,target,evidenceHash,expiry];
 const env={NODE_ENV:'test',
  MFA_RECOVERY_DATABASE_URL:'postgresql://planora_recovery_a:secret@127.0.0.1:5432/planora_test',
  MFA_RECOVERY_AUDIT_URL:'https://audit.example.test/v1/security-audit',
  MFA_RECOVERY_AUDIT_SECRET:secret};
 assert.equal(recoveryConfig(env,inputs).role,role);
 assert.throws(()=>recoveryConfig({...env,MFA_RECOVERY_DATABASE_URL:env.MFA_RECOVERY_DATABASE_URL.replace('planora_recovery_a','planora_runtime')},inputs),/INVALID_RECOVERY_CONFIG/);
 assert.throws(()=>recoveryConfig({...env,MFA_RECOVERY_AUDIT_URL:'http://audit.example.test/v1/security-audit'},inputs),/INVALID_RECOVERY_CONFIG/);
 assert.throws(()=>recoveryConfig({...env,NODE_ENV:'production'},inputs),/PRODUCTION_REQUIRES/);
 assert.equal(recoveryConfig({...env,NODE_ENV:'production',MFA_RECOVERY_PRODUCTION_ACK:'independent-two-person-identity-verified'},inputs).mode,'approve');
 assert.throws(()=>recoveryConfig(env,['approve',caseId,target,evidenceHash,new Date(Date.now()-60000).toISOString()]),/INVALID_RECOVERY_ARGUMENTS/);
 assert.throws(()=>auditSinkConfig({PLANORA_AUDIT_DIR:'relative',PLANORA_AUDIT_SECRET:secret}),/INVALID_AUDIT_SINK_CONFIG/);
});
test('recovery fails closed on unavailable external audit before touching database, then writes auditable result',async()=>{
 const cfg=recoveryConfig({NODE_ENV:'test',
  MFA_RECOVERY_DATABASE_URL:'postgresql://planora_recovery_a:secret@127.0.0.1:5432/planora_test',
  MFA_RECOVERY_AUDIT_URL:'https://audit.example.test/v1/security-audit',
  MFA_RECOVERY_AUDIT_SECRET:secret},['approve',caseId,target,evidenceHash,expiry]);
 let dbCalls=0,auditCalls=0,closed=0;
 class Stub{
  async connect(){dbCalls++;}
  async query(q){
   if(q.startsWith('SELECT session_user'))return {rows:[{role}]};
   if(q.includes('platform_mfa_recovery_approve')){dbCalls++;return {rows:[{state:'pending_second_approver'}]};}
   throw Error('INVALID_SQL');
  }
  async end(){closed++;}
 }
 await assert.rejects(executeRecovery(cfg,{Client:Stub,post:async()=>{throw Error('audit offline');}}),/audit offline/);
 assert.equal(dbCalls,0);
 const r=await executeRecovery(cfg,{Client:Stub,post:async()=>{auditCalls++;}});
 assert.deepEqual(r,{state:'pending_second_approver',caseId});
 assert.equal(dbCalls,2);assert.equal(auditCalls,2);assert.equal(closed,1);
 let payload;
 await postRecoveryAudit(cfg,'approval_requested','attempt',async(_url,options)=>{
  payload=options.body;
  assert.equal(options.headers['x-planora-audit-hmac'],signAudit(secret,options.body));
  return {ok:true,json:async()=>({digest:sha256(options.body)})};
 });
 assert.ok(payload.includes('approval_requested'));
 await assert.rejects(postRecoveryAudit(cfg,'approval_requested','attempt',async()=>({ok:false})),/EXTERNAL_AUDIT_UNAVAILABLE/);
});
