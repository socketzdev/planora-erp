export class FoodWorkspaceRoleError extends Error{
  constructor(status,code='UNAVAILABLE'){super('Não foi possível identificar o perfil Food.');this.status=status;this.code=code;}
}
export async function getFoodWorkspaceRole(fetcher,company,signal){
  const response=await fetcher(`/api/tenant-contexts/${encodeURIComponent(company.tenantId)}/companies/${encodeURIComponent(company.id)}/food/workspace`,
    {credentials:'include',cache:'no-store',signal});
  let data;
  try{data=await response.json();}catch{throw new FoodWorkspaceRoleError(response.status);}
  if(!response.ok)throw new FoodWorkspaceRoleError(response.status,typeof data?.code==='string'?data.code:'UNAVAILABLE');
  if(!data||!['waiter','standard'].includes(data.role))throw new FoodWorkspaceRoleError(503,'INVALID_RESPONSE');
  return data.role;
}

/** Nunca reutiliza o papel de uma empresa quando o operador troca de tenant/empresa. */
export function authorizedWorkspaceMode(mode,validatedScope,currentScope){
  if(typeof validatedScope!=='string'||!validatedScope||validatedScope!==currentScope)return 'loading';
  return ['waiter','standard','loading','error'].includes(mode)?mode:'error';
}
