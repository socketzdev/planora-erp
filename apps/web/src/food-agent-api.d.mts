import type {FoodCompany} from './food-company-access.mjs';
export class FoodAgentError extends Error{ readonly status:number;readonly code:string;constructor(status:number,code?:string);}
export type AgentProduct={name:string;description:string;category:string;priceCents:number};
export type AgentPlan={status:'approval_required';action:'food.product.create';token:string;product:AgentProduct;expiresAt:string;model:string;remainingToday:number}
 |{status:'clarification';message:string;model:string;remainingToday:number};
export type AgentExecution={status:'completed';action:'food.product.create';product:AgentProduct&{id:string};replayed:boolean};
export function isFoodAgentIntent(message:string):boolean;
export function validFoodAgentPlan(data:unknown):boolean;
export function planFoodAgent(fetcher:typeof fetch,company:FoodCompany,branchId:string,message:string,signal?:AbortSignal):Promise<AgentPlan>;
export function executeFoodAgent(fetcher:typeof fetch,company:FoodCompany,branchId:string,token:string,signal?:AbortSignal):Promise<AgentExecution>;
