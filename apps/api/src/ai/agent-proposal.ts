import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { AIScope } from './types';
import type { Identity } from '../auth/tenant-context';

export type DraftProduct={name:string;description:string;category:string;priceCents:number};
export type SignedFoodAgentProposal={version:1;action:'food.product.create';scope:AIScope;userId:string;sessionBinding:string;key:string;expiresAt:number;product:DraftProduct};
export const PRODUCT_CATEGORIES=['Pizzas','Lanches','Porções','Bebidas','Sobremesas','Outros'] as const;
const invalidChars=/[\u0000-\u001f\u007f]/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const lifetime=3*60*1000;

export function productCreationIntent(message:string):boolean{
  const text=message.normalize('NFKC').toLocaleLowerCase('pt-BR');
  if(/\b(n[aã]o|sem)\s+(crie|criar|cadastre|cadastrar|adicione|adicionar|registre|registrar)\b/i.test(text))return false;
  return /\b(crie|criar|cadastre|cadastrar|adicione|adicionar|registre|registrar)\b/i.test(text)
    &&/\b(produto|card[aá]pio|pizza|lanche|bebida|por[cç][aã]o|sobremesa)\b/i.test(text);
}

export function validateAgentProduct(value:unknown):DraftProduct|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const v=value as Record<string,unknown>;
  if(Object.keys(v).some(k=>!['name','description','category','priceCents'].includes(k)))return null;
  if(typeof v.name!=='string'||typeof v.category!=='string'
    ||(v.description!==undefined&&typeof v.description!=='string')
    ||typeof v.priceCents!=='number')return null;
  const name=v.name.trim(),description=(v.description??'') as string;
  if(!name||name.length>100||description.trim().length>120
    ||invalidChars.test(name+description)||!PRODUCT_CATEGORIES.includes(v.category as typeof PRODUCT_CATEGORIES[number])
    ||!Number.isSafeInteger(v.priceCents)||v.priceCents<1||v.priceCents>10000000)return null;
  return {name,description:description.trim(),category:v.category,priceCents:v.priceCents};
}
function sessionBinding(identity:Identity,secret:string):string{
  return createHmac('sha256',secret).update('planora-agent-session\0').update(identity.userId).update('\0').update(identity.sessionId).digest('hex');
}
function mac(data:string,secret:string):Buffer{
  return createHmac('sha256',secret).update('planora-agent-food-v1\0').update(data).digest();
}
export function signFoodAgentProposal(scope:AIScope,identity:Identity,product:DraftProduct,secret:string,now=Date.now()){
  const normalized=validateAgentProduct(product);
  if(secret.length<32||!normalized)throw Error('INVALID_AGENT_SIGNING_CONFIG');
  const proposal:SignedFoodAgentProposal={version:1,action:'food.product.create',scope,
    userId:identity.userId,sessionBinding:sessionBinding(identity,secret),key:randomUUID(),expiresAt:now+lifetime,product:normalized};
  const payload=Buffer.from(JSON.stringify(proposal)).toString('base64url');
  const token=payload+'.'+mac(payload,secret).toString('base64url');
  return {token,proposal};
}
export function verifyFoodAgentProposal(token:unknown,scope:AIScope,identity:Identity,secret:string,now=Date.now()):SignedFoodAgentProposal|null{
  if(typeof token!=='string'||token.length>2200||secret.length<32)return null;
  const match=/^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/.exec(token);
  if(!match)return null;
  const expected=mac(match[1],secret),received=Buffer.from(match[2],'base64url');
  if(received.length!==expected.length||received.toString('base64url')!==match[2]||!timingSafeEqual(received,expected))return null;
  try{
    const value:unknown=JSON.parse(Buffer.from(match[1],'base64url').toString('utf8'));
    if(!value||typeof value!=='object'||Array.isArray(value))return null;
    const p=value as Record<string,unknown>,s=p.scope as Record<string,unknown>|null;
    if(Object.keys(p).sort().join('|')!=='action|expiresAt|key|product|scope|sessionBinding|userId|version'
      ||p.version!==1||p.action!=='food.product.create'||!s
      ||s.tenantId!==scope.tenantId||s.companyId!==scope.companyId||s.branchId!==scope.branchId
      ||Object.keys(s).sort().join('|')!=='branchId|companyId|tenantId'
      ||p.userId!==identity.userId||p.sessionBinding!==sessionBinding(identity,secret)
      ||typeof p.key!=='string'||!uuid.test(p.key)||typeof p.expiresAt!=='number'
      ||!Number.isSafeInteger(p.expiresAt)||p.expiresAt<=now||p.expiresAt>now+lifetime)return null;
    const product=validateAgentProduct(p.product);
    if(!product||JSON.stringify(product)!==JSON.stringify(p.product))return null;
    return p as unknown as SignedFoodAgentProposal;
  }catch{return null;}
}

export function inputContainsExactPrice(message:string,expectedCents:number):boolean{
  const prices:number[]=[];
  const formats=[
    /R\$\s*(\d{1,6}(?:\.\d{3})*(?:,\d{1,2})?)/gi,
    /\b(?:por|pre[cç]o(?:\s+de)?|custa)\s+(?:R\$\s*)?(\d{1,6}(?:,\d{1,2})?)/gi
  ];
  for(const pattern of formats){
    for(const match of message.matchAll(pattern)){
      const [whole,decimal='']=(match[1]??'').replaceAll('.','').split(',');
      const cents=Number(whole)*100+Number(decimal.padEnd(2,'0'));
      if(Number.isSafeInteger(cents))prices.push(cents);
    }
  }
  return prices.includes(expectedCents);
}
