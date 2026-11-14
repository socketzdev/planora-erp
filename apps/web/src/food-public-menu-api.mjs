const path=(company,branchId)=>
  '/api/tenant-contexts/'+encodeURIComponent(company.tenantId)+'/companies/'+encodeURIComponent(company.id)+
  '/branches/'+encodeURIComponent(branchId)+'/food/public-menu';
export class PublicMenuError extends Error{
  constructor(status,code='UNAVAILABLE'){super('Cardápio digital indisponível.');this.status=status;this.code=code;}
}
export function validPublicMenuConfig(v){
  return Boolean(v&&typeof v.enabled==='boolean'&&v.readOnly===true
    &&(v.publicId===null||typeof v.publicId==='string'));
}
async function response(response){
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw new PublicMenuError(response.status,data?.code??'UNAVAILABLE');
  if(!validPublicMenuConfig(data))throw new PublicMenuError(503,'INVALID_RESPONSE');
  return data;
}
export async function readPublicMenuConfig(fetcher,company,branchId,signal){
  return response(await fetcher(path(company,branchId),{credentials:'include',cache:'no-store',signal}));
}
export async function updatePublicMenuConfig(fetcher,company,branchId,action){
  if(!['enable','disable','rotate'].includes(action))throw new PublicMenuError(400,'INVALID_ACTION');
  return response(await fetcher(path(company,branchId),{method:'POST',credentials:'include',cache:'no-store',
    headers:{'content-type':'application/json'},body:JSON.stringify({action})}));
}
export function publicMenuHref(origin,id){
  if(typeof id!=='string'||!/^[a-f0-9-]{36}$/i.test(id))throw new PublicMenuError(400,'INVALID_ID');
  return new URL('/menu/'+encodeURIComponent(id),origin).toString();
}
