export class FoodAgentError extends Error{
  constructor(status,code='AGENT_UNAVAILABLE'){super(code);this.status=status;this.code=code;}
}
const categories=new Set(['Pizzas','Lanches','Porções','Bebidas','Sobremesas','Outros']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const endpoint=(company,branchId)=>'/api/tenant-contexts/'+encodeURIComponent(company.tenantId)+
 '/companies/'+encodeURIComponent(company.id)+'/branches/'+encodeURIComponent(branchId)+'/food/ai/agent';

function validTable(data){
 return !!data&&typeof data.name==='string'&&data.name.trim().length>0&&data.name.length<=60
  &&typeof data.area==='string'&&data.area.trim().length>0&&data.area.length<=60
  &&(data.capacity===null||(Number.isInteger(data.capacity)&&data.capacity>=1&&data.capacity<=30));
}
function validStock(data){
 return !!data&&typeof data.name==='string'&&data.name.trim().length>0&&data.name.length<=100
  &&['un','kg','g','l','ml'].includes(data.unit)
  &&['quantity','minQuantity'].every(k=>typeof data[k]==='number'&&Number.isFinite(data[k])
   &&data[k]>=0&&data[k]<=1000000&&Math.abs(data[k]*1000-Math.round(data[k]*1000))<1e-6);
}
export function isFoodAgentIntent(message){
 if(typeof message!=='string')return false;
 const text=message.normalize('NFKC').toLocaleLowerCase('pt-BR');
 if(/\b(n[aã]o|sem)\s+(crie|criar|cadastre|cadastrar|adicione|adicionar|registre|registrar)\b/i.test(text))return false;
 return /\b(crie|criar|cadastre|cadastrar|adicione|adicionar|registre|registrar)\b/i.test(text)
  &&/\b(produto|card[aá]pio|pizza|lanche|bebida|por[cç][aã]o|sobremesa|mesa|mesas|estoque|insumo|ingrediente|mat[eé]ria[- ]prima)\b/i.test(text);
}
function validProduct(product){
 return product&&typeof product.name==='string'&&product.name.length>0&&product.name.length<=100
  &&typeof product.description==='string'&&product.description.length<=120
  &&categories.has(product.category)
  &&Number.isSafeInteger(product.priceCents)&&product.priceCents>=1&&product.priceCents<=10000000;
}
export function validFoodAgentPlan(data){
 if(!data||typeof data!=='object'||!['approval_required','clarification'].includes(data.status)
    ||typeof data.model!=='string'||!data.model.startsWith('gemini-')
    ||!Number.isInteger(data.remainingToday)||data.remainingToday<0||data.remainingToday>40)return false;
 if(data.status==='clarification')return typeof data.message==='string'&&data.message.length>0&&data.message.length<=600;
 const validAction=data.action==='food.product.create'?validProduct(data.product):
  data.action==='food.table.create'?validTable(data.data):
  data.action==='food.stock.create'?validStock(data.data):false;
 return validAction
  &&typeof data.token==='string'&&data.token.length>50&&data.token.length<2200
  &&typeof data.expiresAt==='string'&&Number.isFinite(Date.parse(data.expiresAt));
}
async function parseResponse(response){
 let data;
 try{data=await response.json();}catch{throw new FoodAgentError(response.status,'AGENT_INVALID_RESPONSE');}
 if(!response.ok)throw new FoodAgentError(response.status,typeof data?.code==='string'?data.code:'AGENT_UNAVAILABLE');
 return data;
}
export async function planFoodAgent(fetcher,company,branchId,message,signal){
 if(typeof message!=='string'||!message.trim()||message.length>2400)throw new FoodAgentError(400,'INVALID_INPUT');
 const response=await fetcher(endpoint(company,branchId)+'/plan',{
  method:'POST',credentials:'include',cache:'no-store',
  headers:{'content-type':'application/json'},body:JSON.stringify({message:message.trim(),consent:true}),signal
 });
 const data=await parseResponse(response);
 if(!validFoodAgentPlan(data))throw new FoodAgentError(503,'AGENT_INVALID_RESPONSE');
 return data;
}
export async function executeFoodAgent(fetcher,company,branchId,token,signal){
 if(typeof token!=='string'||token.length<50||token.length>2200)throw new FoodAgentError(400,'INVALID_TOKEN');
 const response=await fetcher(endpoint(company,branchId)+'/execute',{
  method:'POST',credentials:'include',cache:'no-store',
  headers:{'content-type':'application/json'},body:JSON.stringify({token}),signal
 });
 const data=await parseResponse(response);
 const validAction=data?.action==='food.product.create'?data.product&&uuid.test(data.product.id)&&validProduct(data.product):
  data?.action==='food.table.create'?data.table&&uuid.test(data.table.id)&&validTable(data.table):
  data?.action==='food.stock.create'?data.item&&uuid.test(data.item.id)&&validStock(data.item):false;
 if(data?.status!=='completed'||!validAction||typeof data.replayed!=='boolean')throw new FoodAgentError(503,'AGENT_INVALID_RESPONSE');
 return data;
}

export async function fetchFoodAgentAudit(fetcher,company,branchId,signal){
 const response=await fetcher(endpoint(company,branchId)+'/audit',{
  method:'GET',credentials:'include',cache:'no-store',signal
 });
 const data=await parseResponse(response);
 if(!Array.isArray(data?.events)||data.events.length>30)throw new FoodAgentError(503,'AGENT_INVALID_RESPONSE');
 const kinds=new Set(['prepared','completed']),actions=new Set(['food.product.create','food.table.create','food.stock.create']);
 const safe=data.events.every(e=>e&&uuid.test(e.key)&&actions.has(e.action)&&kinds.has(e.event)
  &&typeof e.occurredAt==='string'&&Number.isFinite(Date.parse(e.occurredAt))
  &&(e.resourceId===null||uuid.test(e.resourceId))&&typeof e.own==='boolean');
 if(!safe)throw new FoodAgentError(503,'AGENT_INVALID_RESPONSE');
 return data.events;
}
