// Offline tool ONLY. This does not run in the Planora API or worker.
import pg from 'pg';
import {pathToFileURL} from 'node:url';
import {newAuditEvent,signAudit,sha256} from '../../../scripts/planora-audit-format.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function recoveryConfig(env,argv){
 const [mode,caseId,targetId,evidenceHash,expires]=argv;
 const db=env.MFA_RECOVERY_DATABASE_URL??'',audit=env.MFA_RECOVERY_AUDIT_URL??'';
 if(!['approve','cancel'].includes(mode)||!uuid.test(caseId??'')
  ||!/^[A-Za-z0-9_-]{1,128}$/.test(targetId??'')
  ||!/^[0-9a-f]{64}$/.test(evidenceHash??'')
  ||typeof expires!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(expires)
  ||!Number.isFinite(Date.parse(expires))||Date.parse(expires)<Date.now()
  ||Date.parse(expires)>Date.now()+20*60_000)throw Error('INVALID_RECOVERY_ARGUMENTS');
 let dbUrl,auditUrl;
 try{dbUrl=new URL(db);auditUrl=new URL(audit);}catch{throw Error('INVALID_RECOVERY_CONFIG');}
 const role=decodeURIComponent(dbUrl.username);
 if(!['postgres:','postgresql:'].includes(dbUrl.protocol)
  ||!['planora_recovery_a','planora_recovery_b'].includes(role)
  ||!dbUrl.password||!dbUrl.hostname||!dbUrl.pathname||dbUrl.pathname==='/'
  ||dbUrl.search||dbUrl.hash
  ||auditUrl.protocol!=='https:'||!auditUrl.hostname||auditUrl.username||auditUrl.password
  ||auditUrl.search||auditUrl.hash||auditUrl.pathname!=='/v1/security-audit'
  ||!env.MFA_RECOVERY_AUDIT_SECRET||Buffer.byteLength(env.MFA_RECOVERY_AUDIT_SECRET)<32)
  throw Error('INVALID_RECOVERY_CONFIG');
 if(env.NODE_ENV==='production'&&env.MFA_RECOVERY_PRODUCTION_ACK!=='independent-two-person-identity-verified')
  throw Error('PRODUCTION_REQUIRES_DUAL_CUSTODY_CONFIRMATION');
 return {mode,caseId,targetId,evidenceHash,expires,db,role,auditUrl:auditUrl.href,secret:env.MFA_RECOVERY_AUDIT_SECRET};
}
export async function postRecoveryAudit(config,action,state,fetcher=fetch){
 const payload=JSON.stringify(newAuditEvent({
  action,caseId:config.caseId,role:config.role,targetId:config.targetId,evidenceHash:config.evidenceHash,state
 }));
 const response=await fetcher(config.auditUrl,{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
  headers:{'content-type':'application/json','x-planora-audit-hmac':signAudit(config.secret,payload)},
  body:payload
 });
 if(!response.ok)throw Error('EXTERNAL_AUDIT_UNAVAILABLE');
 let receipt;try{receipt=await response.json();}catch{throw Error('EXTERNAL_AUDIT_INVALID_ACK');}
 if(!receipt||receipt.digest!==sha256(payload))throw Error('EXTERNAL_AUDIT_INVALID_ACK');
 return receipt;
}
export async function executeRecovery(config,{Client=pg.Client,post=postRecoveryAudit}={}){
 // Mandatory independent evidence before any database change. Never emit raw target identity.
 await post(config,config.mode==='approve'?'approval_requested':'cancellation_requested','attempt');
 const client=new Client({connectionString:config.db,connectionTimeoutMillis:5000});
 try{
  await client.connect();
  const current=(await client.query('SELECT session_user AS role')).rows[0]?.role;
  if(current!==config.role)throw Error('RECOVERY_ROLE_MISMATCH');
  const result=config.mode==='approve'
   ?await client.query('SELECT public.platform_mfa_recovery_approve($1,$2,$3,$4::timestamptz) AS state',
      [config.caseId,config.targetId,config.evidenceHash,config.expires])
   :await client.query('SELECT public.platform_mfa_recovery_cancel($1,$2,$3,$4::timestamptz) AS state',
      [config.caseId,config.targetId,config.evidenceHash,config.expires]);
  const state=result.rows[0]?.state;
  if(!['pending_second_approver','completed','already_completed','cancelled','not_found'].includes(state))
   throw Error('INVALID_RECOVERY_RESULT');
  // If this acknowledgement fails after the SQL commit, the operator must retry
  // the SAME case (which is idempotent); never open a new case to "fix" a timeout.
  await post(config,config.mode==='approve'?'approval_result':'cancellation_result',state);
  return {state,caseId:config.caseId};
 }finally{await client.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const cfg=recoveryConfig(process.env,process.argv.slice(2));
  const r=await executeRecovery(cfg);
  process.stdout.write('Recovery case '+r.caseId+': '+r.state+'\n');
 }catch(error){process.stderr.write((error instanceof Error?error.message:'RECOVERY_FAILED')+'\n');process.exitCode=1;}
}
