import {createHash,createHmac,randomUUID,timingSafeEqual} from 'node:crypto';

const uid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha=/^[0-9a-f]{64}$/;
const roles=new Set(['planora_recovery_a','planora_recovery_b']);
const actions=new Set(['approval_requested','approval_result','cancellation_requested','cancellation_result']);
const states=new Set(['attempt','pending_second_approver','completed','already_completed','cancelled','not_found']);
export const sha256=value=>createHash('sha256').update(value).digest('hex');
export function newAuditEvent({action,caseId,role,targetId,evidenceHash,state}){
 if(!actions.has(action)||!states.has(state)||!uid.test(caseId)||!roles.has(role)
  ||typeof targetId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(targetId)
  ||!sha.test(evidenceHash))throw Error('INVALID_AUDIT_EVENT');
 return {
  version:1,eventId:randomUUID(),at:new Date().toISOString(),action,caseId,
  actorRole:role,targetHash:sha256(targetId),evidenceHash,state
 };
}
export function validAuditEvent(e,now=Date.now()){
 if(!e||typeof e!=='object'||Array.isArray(e)
   ||Object.keys(e).sort().join(',')!==['version','eventId','at','action','caseId','actorRole','targetHash','evidenceHash','state'].sort().join(',')
   ||e.version!==1||!uid.test(e.eventId)||!uid.test(e.caseId)
   ||!roles.has(e.actorRole)||!actions.has(e.action)||!states.has(e.state)
   ||!sha.test(e.targetHash)||!sha.test(e.evidenceHash)
   ||typeof e.at!=='string'||!/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/.test(e.at))return false;
 const time=Date.parse(e.at);
 return Number.isFinite(time)&&time<=now+60_000&&time>=now-5*60_000;
}
export function signAudit(secret,raw){
 if(typeof secret!=='string'||Buffer.byteLength(secret)<32||typeof raw!=='string'||Buffer.byteLength(raw)>4096)
  throw Error('INVALID_AUDIT_SECRET_OR_BODY');
 return createHmac('sha256',secret).update(raw).digest('hex');
}
export function verifyAudit(secret,raw,provided,now=Date.now()){
 if(typeof provided!=='string'||!sha.test(provided))throw Error('INVALID_SIGNATURE');
 const expected=Buffer.from(signAudit(secret,raw),'hex'),actual=Buffer.from(provided,'hex');
 if(actual.length!==expected.length||!timingSafeEqual(actual,expected))throw Error('INVALID_SIGNATURE');
 let event;try{event=JSON.parse(raw);}catch{throw Error('INVALID_AUDIT_BODY');}
 if(!validAuditEvent(event,now))throw Error('INVALID_AUDIT_EVENT');
 return {event,digest:sha256(raw)};
}
