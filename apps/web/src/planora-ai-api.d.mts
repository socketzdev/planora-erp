import type {AITokenUsage} from './ai-token-usage.mjs';
export class PlanoraAIError extends Error { readonly status:number; readonly code:string; constructor(status:number,code?:string); }
export type AIMessage={role:'user'|'model';text:string};
export type FoodSkill={id:'food.tables.summary'|'food.menu.sample'|'food.finance.today'|'food.stock.low';label:string};
export type AIPlan={version:1;domain:'food';readOnly:true;actionRequested:boolean;selection:'server-rule-v1';capabilities:FoodSkill[]};
export type AIReply={answer:string;model:string;role:'manager'|'waiter';remainingToday:number;readOnly:true;contextAsOf:string;sources:string[];plan:AIPlan;evidence:string[];tokenUsage:AITokenUsage};
export function validAIPlan(plan:unknown,role:'manager'|'waiter'):boolean;
export function validAIReply(value:unknown):boolean;
export function askPlanoraAI(fetcher:typeof fetch,company:import('./food-company-access.mjs').FoodCompany,branchId:string,message:string,history?:AIMessage[],signal?:AbortSignal):Promise<AIReply>;
