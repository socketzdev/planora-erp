export class FoodAgentError extends Error{
  constructor(status,code='AGENT_UNAVAILABLE'){super(code);this.status=status;this.code=code;}
}
const categories=new Set(['Pizzas','Lanches','Porções','Bebidas','Sobremesas','Outros']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const endpoint=(company,branchId)=>'/api/tenant-contexts/'+encodeURIComponent(company.tenantId)+
 '/companies/'+encodeURIComponent(company.id)+'/branches/'+encodeURIComponent(branchId)+'/food/ai/agent';

export function isFoodAgentIntent(message){
 if(typeof message!=='string')return false;
 const text=message.normalize('NFKC').toLocaleLowerCase('pt-BR');
 if(/\b(n[aã]o|sem)\s+(crie|criar|cadastre|cadastrar|adicione|adicionar|registre|registrar)\b/i.test(text))return false;
 return /\b(crie|criar|cadastre|cadastrar|adicione|adicionar|registre|registrar)\b/i.test(text)
  &&/\b(produto|card[aá]pio|pizza|lanche|bebida|por[cç][aã]o|sobremesa)\b/i.test(text);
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
 return data.action==='food.product.create'&&validProduct(data.product)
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
 if(data?.status!=='completed'||data.action!=='food.product.create'
  ||!data.product||!uuid.test(data.product.id)||!validProduct(data.product)
  ||typeof data.replayed!=='boolean')throw new FoodAgentError(503,'AGENT_INVALID_RESPONSE');
 return data;
}
