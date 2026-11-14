import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import type {AIScope} from './types';
import type {Identity} from '../auth/tenant-context';

export type AgentCreateTable={name:string;area:string;capacity:number|null};
export type AgentCreateStock={name:string;unit:'un'|'kg'|'g'|'l'|'ml';quantity:number;minQuantity:number};
export type AgentOperationAction='food.table.create'|'food.stock.create';
type AgentOperationData=AgentCreateTable|AgentCreateStock;
export type AgentOperationProposal={
 version:2;action:AgentOperationAction;scope:AIScope;userId:string;sessionBinding:string;
 key:string;expiresAt:number;data:AgentOperationData;
};
const units=['un','kg','g','l','ml'] as const;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const forbidden=/[\u0000-\u001f\u007f]/;

export function operationIntent(raw:string):AgentOperationAction|null{
 if(typeof raw!=='string'||raw.length>2400)return null;
 const value=raw.normalize('NFKC').toLocaleLowerCase('pt-BR');
 if(/\b(n[aã]o|sem)\s+(crie|criar|cadastre|cadastrar|adicione|adicionar|registre|registrar)\b/i.test(value))return null;
 if(!/\b(crie|criar|cadastre|cadastrar|adicione|adicionar|registre|registrar)\b/i.test(value))return null;
 const table=/\b(mesa|mesas)\b/.test(value),stock=/\b(estoque|insumo|ingrediente|mat[eé]ria[- ]prima)\b/.test(value);
 return table!==stock?(table?'food.table.create':'food.stock.create'):null;
}
function cleanedName(v:unknown,max:number):string|null{
 if(typeof v!=='string')return null;
 const name=v.trim();
 return name&&name.length<=max&&!forbidden.test(name)?name:null;
}
function quantity(v:unknown):number|null{
 if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1000000)return null;
 if(Math.abs(Math.round(v*1000)-v*1000)>1e-6)return null;
 return Math.round(v*1000)/1000;
}
export function validAgentOperation(action:AgentOperationAction,input:unknown):AgentOperationData|null{
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const value=input as Record<string,unknown>,keys=Object.keys(value).sort().join('|');
 if(action==='food.table.create'){
  if(keys!=='area|capacity|name')return null;
  const name=cleanedName(value.name,60),area=cleanedName(value.area,60);
  const capacity=value.capacity;
  if(!name||!area||!(capacity===null||(typeof capacity==='number'&&Number.isInteger(capacity)&&capacity>=1&&capacity<=30)))return null;
  return {name,area,capacity:capacity as number|null};
 }
 if(action==='food.stock.create'){
  if(keys!=='minQuantity|name|quantity|unit')return null;
  const name=cleanedName(value.name,100),unit=value.unit;
  const amount=quantity(value.quantity),min=quantity(value.minQuantity);
  if(!name||typeof unit!=='string'||!units.includes(unit as typeof units[number])||amount===null||min===null)return null;
  return {name,unit:unit as AgentCreateStock['unit'],quantity:amount,minQuantity:min};
 }
 return null;
}
function bind(identity:Identity,secret:string):string{
 return createHmac('sha256',secret).update('planora-agent-session\0').update(identity.userId).update('\0').update(identity.sessionId).digest('hex');
}
function signature(encoded:string,secret:string):Buffer{
 return createHmac('sha256',secret).update('planora-agent-operation-v2\0').update(encoded).digest();
}
export function signAgentOperation(scope:AIScope,identity:Identity,action:AgentOperationAction,input:unknown,secret:string,now=Date.now()){
 const data=validAgentOperation(action,input);
 if(!data||secret.length<32)throw Error('INVALID_AGENT_OPERATION');
 const proposal:AgentOperationProposal={version:2,action,scope,userId:identity.userId,
  sessionBinding:bind(identity,secret),key:randomUUID(),expiresAt:now+180000,data};
 const encoded=Buffer.from(JSON.stringify(proposal)).toString('base64url');
 return {proposal,token:encoded+'.'+signature(encoded,secret).toString('base64url')};
}
export function verifyAgentOperation(token:unknown,scope:AIScope,identity:Identity,secret:string,now=Date.now()):AgentOperationProposal|null{
 if(typeof token!=='string'||token.length>1800||secret.length<32)return null;
 const parts=/^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/.exec(token);
 if(!parts)return null;
 const wanted=signature(parts[1],secret),given=Buffer.from(parts[2],'base64url');
 if(given.length!==wanted.length||given.toString('base64url')!==parts[2]||!timingSafeEqual(given,wanted))return null;
 try{
  const obj:unknown=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'));
  if(!obj||typeof obj!=='object'||Array.isArray(obj))return null;
  const p=obj as Record<string,unknown>,s=p.scope as Record<string,unknown>|null;
  if(Object.keys(p).sort().join('|')!=='action|data|expiresAt|key|scope|sessionBinding|userId|version'
   ||p.version!==2||!s||Object.keys(s).sort().join('|')!=='branchId|companyId|tenantId'
   ||s.tenantId!==scope.tenantId||s.companyId!==scope.companyId||s.branchId!==scope.branchId
   ||p.userId!==identity.userId||p.sessionBinding!==bind(identity,secret)
   ||typeof p.key!=='string'||!uuid.test(p.key)
   ||typeof p.expiresAt!=='number'||!Number.isSafeInteger(p.expiresAt)||p.expiresAt<=now||p.expiresAt>now+180000)return null;
  if(p.action!=='food.table.create'&&p.action!=='food.stock.create')return null;
  const validated=validAgentOperation(p.action,p.data);
  if(!validated||JSON.stringify(validated)!==JSON.stringify(p.data))return null;
  return p as AgentOperationProposal;
 }catch{return null;}
}
export function explicitNumbersMatch(action:AgentOperationAction,message:string,data:AgentOperationData):boolean{
 const lowered=message.normalize('NFKC').toLocaleLowerCase('pt-BR');
 const normalized=(value:string)=>value.normalize('NFKC').toLocaleLowerCase('pt-BR').trim();
 if(action==='food.table.create'){
  const t=data as AgentCreateTable;
  return lowered.includes(normalized(t.name))&&lowered.includes(normalized(t.area))
    &&(t.capacity===null||new RegExp('\\b'+t.capacity+'\\s*(?:pessoas?|lugares?|assentos?|cadeiras?)\\b','i').test(lowered));
 }
 const stock=data as AgentCreateStock;
 const expressed=[...message.matchAll(/(?:\b\d{1,7}(?:[.,]\d{1,3})?\b)/g)].map(m=>Number(m[0].replace(',','.')));
 return lowered.includes(normalized(stock.name))&&expressed.includes(stock.quantity)&&expressed.includes(stock.minQuantity);
}
