import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import type {AIScope} from './types';
import type {Identity} from '../auth/tenant-context';

export type ResourceAction='food.stock.create'|'food.table.create';
export type StockDraft={name:string;unit:'un'|'kg'|'g'|'l'|'ml';quantity:number;minQuantity:number};
export type TableDraft={name:string;area:string;capacity:number|null};
export type ResourceDraft={action:'food.stock.create';item:StockDraft}|{action:'food.table.create';table:TableDraft};
export type ResourceProposal={version:1;action:ResourceAction;scope:AIScope;userId:string;sessionBinding:string;key:string;expiresAt:number;resource:StockDraft|TableDraft};
const actions=['food.stock.create','food.table.create'] as const;
const units=new Set(['un','kg','g','l','ml']);
const control=/[\u0000-\u001f\u007f]/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const expiryWindow=180000;
const normalizedText=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();

export function resourceCreationIntent(message:string):ResourceAction|null{
 if(typeof message!=='string')return null;
 const text=normalizedText(message);
 if(/\b(nao|sem)\s+(crie|criar|cadastre|cadastrar|adicione|adicionar|registre|registrar)\b/.test(text))return null;
 if(!/\b(crie|criar|cadastre|cadastrar|adicione|adicionar|registre|registrar)\b/.test(text))return null;
 if(/\b(estoque|insumo|ingrediente)\b/.test(text))return 'food.stock.create';
 if(/\b(mesa|mesas)\b/.test(text))return 'food.table.create';
 return null;
}
function amount(value:unknown):number|null{
 if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>1000000)return null;
 return Math.abs(value*1000-Math.round(value*1000))<0.000001?Number(value.toFixed(3)):null;
}
export function validateStockDraft(value:unknown):StockDraft|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const v=value as Record<string,unknown>;
 if(Object.keys(v).some(k=>!['name','unit','quantity','minQuantity'].includes(k))||typeof v.name!=='string'
   ||typeof v.unit!=='string'||!units.has(v.unit))return null;
 const name=v.name.trim(),quantity=amount(v.quantity),minQuantity=amount(v.minQuantity);
 if(!name||name.length>100||control.test(name)||quantity===null||minQuantity===null)return null;
 return {name,unit:v.unit as StockDraft['unit'],quantity,minQuantity};
}
export function validateTableDraft(value:unknown):TableDraft|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const v=value as Record<string,unknown>;
 if(Object.keys(v).some(k=>!['name','area','capacity'].includes(k))
  ||typeof v.name!=='string'||typeof v.area!=='string')return null;
 const name=v.name.trim(),area=v.area.trim(),capacity=v.capacity??null;
 if(!name||name.length>60||!area||area.length>60||control.test(name+area)
  ||(capacity!==null&&(typeof capacity!=='number'||!Number.isInteger(capacity)||capacity<1||capacity>30)))return null;
 return {name,area,capacity:capacity as number|null};
}
export function explicitResourceDetails(message:string,draft:ResourceDraft):boolean{
 const text=normalizedText(message);
 if(!text||!text.includes(normalizedText(draft.action==='food.stock.create'?draft.item.name:draft.table.name)))return false;
 const amounts=[...message.matchAll(/\b\d+(?:[.,]\d{1,3})?\b/g)].map(match=>Number(match[0].replace(',','.')));
 if(draft.action==='food.table.create'){
  if(!text.includes(normalizedText(draft.table.area)))return false;
  return draft.table.capacity===null||(
   amounts.includes(draft.table.capacity)&&/\b(para|capacidade|lugares|pessoas)\b/.test(text));
 }
 const {quantity,minQuantity,unit}=draft.item;
 return /\b(minimo|minima)\b/.test(text)&&text.includes(unit)
   &&amounts.includes(quantity)&&amounts.includes(minQuantity);
}
function binding(identity:Identity,secret:string):string{
 return createHmac('sha256',secret).update('planora-agent-session\0').update(identity.userId).update('\0').update(identity.sessionId).digest('hex');
}
function digest(payload:string,secret:string):Buffer{
 return createHmac('sha256',secret).update('planora-agent-resource-v1\0').update(payload).digest();
}
export function signResourceProposal(scope:AIScope,identity:Identity,draft:ResourceDraft,secret:string,now=Date.now()){
 const resource=draft.action==='food.stock.create'?validateStockDraft(draft.item):validateTableDraft(draft.table);
 if(secret.length<32||!resource)throw Error('INVALID_RESOURCE_PROPOSAL');
 const proposal:ResourceProposal={version:1,action:draft.action,scope,userId:identity.userId,
  sessionBinding:binding(identity,secret),key:randomUUID(),expiresAt:now+expiryWindow,resource};
 const payload=Buffer.from(JSON.stringify(proposal)).toString('base64url');
 return {token:payload+'.'+digest(payload,secret).toString('base64url'),proposal};
}
export function verifyResourceProposal(token:unknown,scope:AIScope,identity:Identity,secret:string,now=Date.now()):ResourceProposal|null{
 if(typeof token!=='string'||token.length>2200||secret.length<32)return null;
 const match=/^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/.exec(token);
 if(!match)return null;
 const expected=digest(match[1],secret),actual=Buffer.from(match[2],'base64url');
 if(actual.length!==expected.length||actual.toString('base64url')!==match[2]||!timingSafeEqual(actual,expected))return null;
 try{
  const value:unknown=JSON.parse(Buffer.from(match[1],'base64url').toString('utf8'));
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const p=value as Record<string,unknown>,s=p.scope as Record<string,unknown>|undefined;
  if(process.env.PLANORA_AGENT_VERIFY_DIAGNOSTIC==='1')console.error('VERIFIER_CHECKS',{
    version:p.version,action:p.action,validAction:actions.includes(p.action as ResourceAction),
    scopePresent:Boolean(s),scopeKeys:s?Object.keys(s):[],
    matchingScope:Boolean(s&&s.tenantId===scope.tenantId&&s.companyId===scope.companyId&&s.branchId===scope.branchId),
    userMatches:p.userId===identity.userId,bindingMatches:p.sessionBinding===binding(identity,secret),
    isUuid:typeof p.key==='string'&&uuid.test(p.key),
    expires:p.expiresAt,now,window:expiryWindow,
    expiryValid:typeof p.expiresAt==='number'&&Number.isSafeInteger(p.expiresAt)&&p.expiresAt>now&&p.expiresAt<=now+expiryWindow
  });
  if(p.version!==1||!actions.includes(p.action as ResourceAction)||!s
    ||typeof s!=='object'||Array.isArray(s)
    ||s.tenantId!==scope.tenantId||s.companyId!==scope.companyId||s.branchId!==scope.branchId
    ||p.userId!==identity.userId||p.sessionBinding!==binding(identity,secret)
    ||typeof p.key!=='string'||!uuid.test(p.key)
    ||typeof p.expiresAt!=='number'||!Number.isSafeInteger(p.expiresAt)
    ||p.expiresAt<=now||p.expiresAt>now+expiryWindow)return null;
  const validated=p.action==='food.stock.create'?validateStockDraft(p.resource):validateTableDraft(p.resource);
  if(process.env.PLANORA_AGENT_VERIFY_DIAGNOSTIC==='1')console.error('VERIFIER_DRAFT_VALID',Boolean(validated));
  if(!validated)return null;
  return {...p,resource:validated} as ResourceProposal;
 }catch(error){if(process.env.PLANORA_AGENT_VERIFY_DIAGNOSTIC==='1')console.error('VERIFIER_CAUGHT',error);return null;}
}
