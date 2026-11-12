import type {FoodCompany} from './food-company-access.mjs';
export class FoodWorkspaceRoleError extends Error{readonly status:number;readonly code:string;constructor(status:number,code?:string);}
export function getFoodWorkspaceRole(fetcher:typeof fetch,company:Pick<FoodCompany,'tenantId'|'id'>,signal?:AbortSignal):Promise<'waiter'|'standard'>;
export function authorizedWorkspaceMode(mode:string,validatedScope:string,currentScope:string):'waiter'|'standard'|'loading'|'error';
