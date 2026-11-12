export class CommercialContractsError extends Error{
  constructor(status,code='UNAVAILABLE'){super('Não foi possível consultar os contratos comerciais.');this.status=status;this.code=code;}
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const nonNegative=value=>Number.isSafeInteger(value)&&value>=0;
const validDate=value=>typeof value==='string'&&!Number.isNaN(Date.parse(value));
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const states=['proposed','trial','manual','cancelled'];
const effectiveStates=[...states,'expired'];
export function validContract(value){
  return object(value)&&typeof value.tenantId==='string'&&uuid.test(value.tenantId)
    &&typeof value.companyId==='string'&&uuid.test(value.companyId)
    &&typeof value.companyName==='string'&&value.companyName.length>0
    &&typeof value.planId==='string'&&uuid.test(value.planId)
    &&typeof value.planName==='string'&&value.planName.length>0
    &&nonNegative(value.priceCents)&&value.priceCents<=100000000
    &&value.currency==='BRL'&&['monthly','yearly'].includes(value.billingPeriod)
    &&states.includes(value.status)&&effectiveStates.includes(value.effectiveStatus)
    &&(value.status==='trial'?(validDate(value.trialEndsAt)&&['trial','expired'].includes(value.effectiveStatus)):
      value.trialEndsAt===null&&value.effectiveStatus===value.status)
    &&Number.isSafeInteger(value.version)&&value.version>=1
    &&validDate(value.createdAt)&&validDate(value.updatedAt);
}
export function validContractSnapshot(value){
  if(!object(value)||!validDate(value.serverTime)||!object(value.summary)
    ||!Array.isArray(value.contracts)||value.contracts.length>100||!value.contracts.every(validContract)
    ||!Array.isArray(value.events)||value.events.length>30
    ||!value.events.every(e=>object(e)&&typeof e.id==='string'&&uuid.test(e.id)
      &&typeof e.tenantId==='string'&&uuid.test(e.tenantId)
      &&typeof e.companyId==='string'&&uuid.test(e.companyId)
      &&typeof e.companyName==='string'
      &&['assigned','updated'].includes(e.action)&&typeof e.toStatus==='string'
      &&(e.fromStatus===null||typeof e.fromStatus==='string')
      &&typeof e.planId==='string'&&uuid.test(e.planId)
      &&Number.isInteger(e.version)&&validDate(e.changedAt)))return false;
  const s=value.summary;
  return ['total','proposed','trial','expired','manual','cancelled'].every(k=>nonNegative(s[k]))
    &&s.proposed+s.trial+s.expired+s.manual+s.cancelled===s.total;
}
export function validateContractDraft(value){
  if(!object(value))return null;
  const keys=['tenantId','companyId','planId','status','trialDays','expectedVersion'];
  if(Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k)))return null;
  for(const k of ['tenantId','companyId','planId'])if(typeof value[k]!=='string'||!uuid.test(value[k]))return null;
  if(!states.includes(value.status)||!nonNegative(value.expectedVersion)||value.expectedVersion>999999999)return null;
  if(value.status==='trial'){
    if(!Number.isInteger(value.trialDays)||value.trialDays<1||value.trialDays>90)return null;
  } else if(value.trialDays!==null)return null;
  if(value.status==='cancelled'&&value.expectedVersion===0)return null;
  return {...value,tenantId:value.tenantId.toLowerCase(),companyId:value.companyId.toLowerCase(),planId:value.planId.toLowerCase()};
}
async function data(response){
  let parsed;
  try{parsed=await response.json();}catch{throw new CommercialContractsError(response.status);}
  if(!response.ok)throw new CommercialContractsError(response.status,typeof parsed?.code==='string'?parsed.code:'UNAVAILABLE');
  return parsed;
}
export async function getCommercialContracts(fetcher,signal,limit=100){
  if(!Number.isInteger(limit)||limit<1||limit>100)throw new CommercialContractsError(400,'INVALID_QUERY');
  const result=await data(await fetcher(`/api/platform/contracts?limit=${limit}`,{credentials:'include',cache:'no-store',signal}));
  if(!validContractSnapshot(result))throw new CommercialContractsError(503,'INVALID_RESPONSE');
  return result;
}
export async function saveCommercialContract(fetcher,draft,viewerId,key){
  const payload=validateContractDraft(draft);
  if(!payload||!viewerId||typeof key!=='string'||!uuid.test(key))throw new CommercialContractsError(400,'INVALID_CONTRACT');
  const result=await data(await fetcher('/api/platform/contracts',{
    method:'POST',credentials:'include',cache:'no-store',
    headers:{'content-type':'application/json','x-planora-actor':viewerId,'idempotency-key':key},
    body:JSON.stringify(payload),
  }));
  if(!object(result)||!object(result.contract)||typeof result.replayed!=='boolean'
    ||!uuid.test(String(result.contract.tenantId))||!uuid.test(String(result.contract.companyId))
    ||!uuid.test(String(result.contract.planId))||!Number.isSafeInteger(result.contract.version))
    throw new CommercialContractsError(503,'INVALID_RESPONSE');
  return result;
}
export async function searchCompanyForContract(fetcher,query='',signal){
  if(typeof query!=='string'||query.length>100)throw new CommercialContractsError(400,'INVALID_QUERY');
  const result=await data(await fetcher(`/api/platform/companies?limit=50&query=${encodeURIComponent(query.trim())}`,
    {credentials:'include',cache:'no-store',signal}));
  if(!object(result)||!Array.isArray(result.companies)||result.companies.length>50
    ||!result.companies.every(c=>object(c)&&typeof c.tenantId==='string'&&uuid.test(c.tenantId)
      &&typeof c.id==='string'&&uuid.test(c.id)&&typeof c.name==='string'&&c.name.length>0))
    throw new CommercialContractsError(503,'INVALID_RESPONSE');
  return result.companies;
}
