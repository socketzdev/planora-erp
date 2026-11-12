export class FoodStaffError extends Error{
  constructor(status,code='UNAVAILABLE'){super('Não foi possível gerenciar os garçons.');this.status=status;this.code=code;}
}
const path=(company,branchId)=>`/api/tenant-contexts/${encodeURIComponent(company.tenantId)}/companies/${encodeURIComponent(company.id)}/branches/${encodeURIComponent(branchId)}/food/staff`;
async function json(response){
  let data;
  try{data=await response.json();}catch{throw new FoodStaffError(response.status);}
  if(!response.ok)throw new FoodStaffError(response.status,typeof data?.code==='string'?data.code:'UNAVAILABLE');
  return data;
}
const emailValid=email=>typeof email==='string'&&email.trim().length>=4&&email.length<=254
  &&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
export async function getFoodStaff(fetcher,company,branchId,signal){
  const data=await json(await fetcher(path(company,branchId),{credentials:'include',cache:'no-store',signal}));
  if(!data||!Array.isArray(data.waiters)||data.waiters.length>100
    ||!Number.isSafeInteger(data.count)||data.count<0||data.count<data.waiters.length
    ||!data.waiters.every(v=>v&&typeof v.name==='string'&&v.name.length>0&&emailValid(v.email))
    ||new Set(data.waiters.map(v=>v.email.toLowerCase())).size!==data.waiters.length)
    throw new FoodStaffError(503,'INVALID_RESPONSE');
  return data;
}
export async function setFoodWaiter(fetcher,company,branchId,email,enabled){
  if(!emailValid(email)||typeof enabled!=='boolean')throw new FoodStaffError(400,'INVALID_STAFF');
  const data=await json(await fetcher(path(company,branchId),{
    method:'POST',credentials:'include',cache:'no-store',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({email:email.trim().toLowerCase(),enabled}),
  }));
  if(!data||typeof data.enabled!=='boolean'||typeof data.changed!=='boolean'||data.enabled!==enabled)
    throw new FoodStaffError(503,'INVALID_RESPONSE');
  return data;
}
