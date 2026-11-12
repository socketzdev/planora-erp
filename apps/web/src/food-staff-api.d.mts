import type {FoodCompany} from './food-company-access.mjs';
type Company=Pick<FoodCompany,'tenantId'|'id'>;
export class FoodStaffError extends Error{readonly status:number;readonly code:string;constructor(status:number,code?:string);}
export type FoodWaiter={name:string;email:string};
export function getFoodStaff(fetcher:typeof fetch,company:Company,branchId:string,signal?:AbortSignal):Promise<{waiters:FoodWaiter[];count:number}>;
export function setFoodWaiter(fetcher:typeof fetch,company:Company,branchId:string,email:string,enabled:boolean):Promise<{enabled:boolean;changed:boolean}>;
