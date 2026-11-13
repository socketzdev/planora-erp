export class PlanoraAIError extends Error { readonly status:number; readonly code:string; constructor(status:number,code?:string); }
export type AIMessage={role:'user'|'model';text:string};
export type AIReply={answer:string;model:string;role:'manager'|'waiter';remainingToday:number;readOnly:true;contextAsOf:string;sources:string[]};
export function validAIReply(value:unknown):boolean;
export function askPlanoraAI(fetcher:typeof fetch,company:import('./food-company-access.mjs').FoodCompany,branchId:string,message:string,history?:AIMessage[],signal?:AbortSignal):Promise<AIReply>;
