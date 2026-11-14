import {createHmac,timingSafeEqual} from 'node:crypto';

export const OPTIONAL_MFA_READ_PERMISSIONS=Object.freeze([
 'platform.overview.read','platform.catalog.read','platform.access.read'
]);
const ttl=60*60*1000;
const cookieName='planora_platform_mfa_skip_v1';
export {cookieName as optionalMfaCookieName};

export type OptionalFactorState={
 enabled:boolean;verified:boolean|null;secret:string|null;grant_id:string;mfa_generation:string;role_state:string;permissions:string[]
};
export type OptionalSession={session:{id:string};user:{id:string}};

export function optionalMfaEligible(factor:OptionalFactorState|null):boolean{
 return !!factor&&factor.enabled===false&&factor.verified!==true&&factor.permissions.length>0;
}
export function limitedPlatformPermissions(perms:readonly string[]):string[]{
 return perms.filter(p=>OPTIONAL_MFA_READ_PERMISSIONS.includes(p));
}
function mac(expiry:string,session:OptionalSession,factor:OptionalFactorState,secret:string):Buffer{
 return createHmac('sha256',secret).update(JSON.stringify([
  'planora-mfa-optional-read-v1',expiry,session.user.id,session.session.id,
  factor.grant_id,factor.mfa_generation,factor.role_state
 ])).digest();
}
export function createOptionalMfaProof(session:OptionalSession,factor:OptionalFactorState,secret:string,now=Date.now()):string{
 if(!optionalMfaEligible(factor)||Buffer.byteLength(secret)<32)throw Error('OPTIONAL_MFA_NOT_ALLOWED');
 const expiry=String(now+ttl);
 return expiry+'.'+mac(expiry,session,factor,secret).toString('base64url');
}
export function readOptionalMfaProof(cookies:string|undefined,session:OptionalSession,factor:OptionalFactorState,secret:string,now=Date.now()):number|null{
 if(!optionalMfaEligible(factor)||!cookies||Buffer.byteLength(secret)<32)return null;
 const items=cookies.split(';').map(p=>p.trim()).filter(p=>p.startsWith(cookieName+'='));
 if(items.length!==1)return null;
 const match=/^([0-9]{13})\.([A-Za-z0-9_-]{43})$/.exec(items[0].slice(cookieName.length+1));
 if(!match)return null;
 const expiry=Number(match[1]);
 if(!Number.isSafeInteger(expiry)||expiry<=now||expiry>now+ttl)return null;
 const expected=mac(match[1],session,factor,secret);
 const provided=Buffer.from(match[2],'base64url');
 if(provided.length!==expected.length||provided.toString('base64url')!==match[2]||!timingSafeEqual(provided,expected))return null;
 return expiry;
}
