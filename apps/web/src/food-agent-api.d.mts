import type {FoodCompany} from './food-company-access.mjs';
export class FoodAgentError extends Error{ readonly status:number;readonly code:string;constructor(status:number,code?:string);}
export type AgentProduct={name:string;description:string;category:string;priceCents:number};
export type AgentTable={name:string;area:string;capacity:number|null};
export type AgentStock={name:string;unit:'un'|'kg'|'g'|'l'|'ml';quantity:number;minQuantity:number};
export type AgentPlan=
 {status:'approval_required';action:'food.product.create';token:string;product:AgentProduct;expiresAt:string;model:string;remainingToday:number}
 |{status:'approval_required';action:'food.table.create';token:string;data:AgentTable;expiresAt:string;model:string;remainingToday:number}
 |{status:'approval_required';action:'food.stock.create';token:string;data:AgentStock;expiresAt:string;model:string;remainingToday:number}
 |{status:'clarification';message:string;model:string;remainingToday:number};
export type AgentExecution=
 {status:'completed';action:'food.product.create';product:AgentProduct&{id:string};replayed:boolean}
 |{status:'completed';action:'food.table.create';table:AgentTable&{id:string;status:string};replayed:boolean}
 |{status:'completed';action:'food.stock.create';item:AgentStock&{id:string};replayed:boolean};
export type AgentAuditEvent={key:string;action:'food.product.create'|'food.table.create'|'food.stock.create';event:'prepared'|'completed';resourceId:string|null;occurredAt:string;own:boolean};
export function isFoodAgentIntent(message:string):boolean;
export function validFoodAgentPlan(data:unknown):boolean;
export function planFoodAgent(fetcher:typeof fetch,company:FoodCompany,branchId:string,message:string,signal?:AbortSignal):Promise<AgentPlan>;
export function executeFoodAgent(fetcher:typeof fetch,company:FoodCompany,branchId:string,token:string,signal?:AbortSignal):Promise<AgentExecution>;
export function fetchFoodAgentAudit(fetcher:typeof fetch,company:FoodCompany,branchId:string,signal?:AbortSignal):Promise<AgentAuditEvent[]>;
