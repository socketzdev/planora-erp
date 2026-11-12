export class CommercialPlansError extends Error{
  constructor(status,code='UNAVAILABLE'){super('Não foi possível carregar os planos comerciais.');this.status=status;this.code=code;}
}
const isObject=value=>value&&typeof value==='object'&&!Array.isArray(value);
const safeInt=value=>Number.isSafeInteger(value)&&value>=0;
const date=value=>typeof value==='string'&&!Number.isNaN(Date.parse(value));
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const validPlan=value=>isObject(value)&&typeof value.id==='string'&&uuid.test(value.id)
  &&typeof value.code==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.code)
  &&typeof value.name==='string'&&value.name.length>=2&&value.name.length<=80
  &&typeof value.description==='string'&&value.description.length<=500
  &&safeInt(value.priceCents)&&value.priceCents<=100000000
  &&value.currency==='BRL'&&['monthly','yearly'].includes(value.billingPeriod)
  &&['draft','published','archived'].includes(value.state)
  &&Number.isSafeInteger(value.version)&&value.version>=1
  &&date(value.createdAt)&&date(value.updatedAt);
export function validPlanSnapshot(value){
  if(!isObject(value)||!date(value.serverTime)||!Array.isArray(value.plans)
    ||value.plans.length>250||!value.plans.every(validPlan)||!isObject(value.summary)||!Array.isArray(value.events)
    ||value.events.length>30||!value.events.every(event=>isObject(event)&&typeof event.id==='string'
      &&typeof event.planId==='string'&&typeof event.planName==='string'
      &&['created','updated'].includes(event.action)&&Number.isInteger(event.version)&&date(event.changedAt)))return false;
  const s=value.summary;
  return ['total','draft','published','archived'].every(key=>safeInt(s[key]))
    &&s.draft+s.published+s.archived===s.total;
}
async function read(response){
  let data;
  try{data=await response.json();}catch{throw new CommercialPlansError(response.status);}
  if(!response.ok)throw new CommercialPlansError(response.status,typeof data?.code==='string'?data.code:'UNAVAILABLE');
  return data;
}
export async function getCommercialPlans(fetcher,signal){
  const data=await read(await fetcher('/api/platform/plans',{credentials:'include',cache:'no-store',signal}));
  if(!validPlanSnapshot(data))throw new CommercialPlansError(503,'INVALID_RESPONSE');
  return data;
}
export function validatePlanDraft(input){
  if(!isObject(input))return null;
  const keys=['id','code','name','description','priceCents','billingPeriod','state','expectedVersion'];
  if(Object.keys(input).length!==keys.length||keys.some(key=>!Object.hasOwn(input,key)))return null;
  if(!(input.id===null||(typeof input.id==='string'&&uuid.test(input.id))))return null;
  if(typeof input.code!=='string'||input.code.length<2||input.code.length>40||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.code))return null;
  if(typeof input.name!=='string'||input.name.trim().length<2||input.name.trim().length>80||/[\x00-\x1f\x7f]/.test(input.name))return null;
  if(typeof input.description!=='string'||input.description.length>500||/[\x00-\x1f\x7f]/.test(input.description))return null;
  if(!safeInt(input.priceCents)||input.priceCents>100000000)return null;
  if(!['monthly','yearly'].includes(input.billingPeriod)||!['draft','published','archived'].includes(input.state))return null;
  if(!safeInt(input.expectedVersion)||input.expectedVersion>999999999||(input.id===null&&input.expectedVersion!==0))return null;
  return {...input,id:typeof input.id==='string'?input.id.toLowerCase():null,name:input.name.trim()};
}
export async function saveCommercialPlan(fetcher,draft,viewerId,idempotencyKey){
  const payload=validatePlanDraft(draft);
  if(!payload)throw new CommercialPlansError(400,'INVALID_PLAN');
  if(typeof viewerId!=='string'||!viewerId||typeof idempotencyKey!=='string'||!uuid.test(idempotencyKey))
    throw new CommercialPlansError(400,'INVALID_REQUEST');
  const result=await read(await fetcher('/api/platform/plans',{
    method:'POST',credentials:'include',cache:'no-store',
    headers:{'content-type':'application/json','x-planora-actor':viewerId,'idempotency-key':idempotencyKey},
    body:JSON.stringify(payload),
  }));
  if(!isObject(result)||!validPlan(result.plan)||typeof result.replayed!=='boolean')
    throw new CommercialPlansError(503,'INVALID_RESPONSE');
  return result;
}
