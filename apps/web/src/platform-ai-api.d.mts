export class PlatformAIError extends Error { readonly status:number; readonly code:string; constructor(status:number,code?:string); }
export type PlatformAIMessage={role:'user'|'model';text:string};
export type PlatformAIReply={answer:string;model:string;role:'platform';remainingToday:number;readOnly:true;contextAsOf:string;sources:string[]};
export function validPlatformAIResponse(value:unknown):boolean;
export function askPlatformAI(fetcher:typeof fetch,message:string,history?:PlatformAIMessage[],signal?:AbortSignal):Promise<PlatformAIReply>;
