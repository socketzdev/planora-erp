import type {FoodCompany} from './food-company-access.mjs';
export class PublicMenuError extends Error {status:number;code:string;constructor(status:number,code?:string);}
export type PublicMenuConfig={enabled:boolean;publicId:string|null;updatedAt:string|null;readOnly:true};
export function validPublicMenuConfig(v:unknown):boolean;
export function readPublicMenuConfig(fetcher:typeof fetch,company:FoodCompany,branchId:string,signal?:AbortSignal):Promise<PublicMenuConfig>;
export function updatePublicMenuConfig(fetcher:typeof fetch,company:FoodCompany,branchId:string,action:'enable'|'disable'|'rotate'):Promise<PublicMenuConfig>;
export function publicMenuHref(origin:string,id:string):string;
