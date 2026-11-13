import type {AITokenUsage} from './ai-token-usage.mjs';
export class PlatformAIError extends Error { readonly status:number; readonly code:string; constructor(status:number,code?:string); }
export type PlatformAIMessage={role:'user'|'model';text:string};
export type PlatformSkill={id:'platform.companies.summary'|'platform.provision.jobs';label:string};
export type PlatformAIPlan={version:1;domain:'platform';readOnly:true;actionRequested:boolean;selection:'server-rule-v1';capabilities:PlatformSkill[]};
export type PlatformAIReply={answer:string;model:string;role:'platform';remainingToday:number;readOnly:true;contextAsOf:string;sources:string[];plan:PlatformAIPlan;evidence:string[];tokenUsage:AITokenUsage};
export function validPlatformAIPlan(plan:unknown):boolean;
export function validPlatformAIResponse(value:unknown):boolean;
export function askPlatformAI(fetcher:typeof fetch,message:string,history?:PlatformAIMessage[],signal?:AbortSignal):Promise<PlatformAIReply>;
