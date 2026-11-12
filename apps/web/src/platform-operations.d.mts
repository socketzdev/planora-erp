export type PlatformJobState='queued'|'running'|'retry_wait'|'blocked'|'failed'|'completed';
export type PlatformJobStep={step:'validate'|'owner'|'plan'|'activate';state:'waiting'|'completed'|'failed'};
export type PlatformJob={
  tenantId:string;companyId:string;companyName:string;tenantStatus:string;state:PlatformJobState;
  blockedReason:string|null;lastErrorCode:string|null;attempts:number;nextAttemptAt:string;updatedAt:string;steps:PlatformJobStep[];
};
export type PlatformOperationsSummary={companies:number;activeCompanies:number;pendingCompanies:number;jobs:number;
  queued:number;running:number;retryWait:number;blocked:number;failed:number;completed:number};
export type PlatformOperationsEvent={id:string;tenantId:string;companyId:string;companyName:string;
  event:'queued'|'claimed'|'retry_scheduled'|'blocked'|'failed'|'retry_requested';occurredAt:string};
export type PlatformOperationsSnapshot={serverTime:string;summary:PlatformOperationsSummary;jobs:PlatformJob[];events:PlatformOperationsEvent[]};
export class PlatformOperationsError extends Error{readonly status:number;readonly code:string;constructor(status:number,code?:string);}
export function validOperations(data:unknown):data is PlatformOperationsSnapshot;
export function getPlatformOperations(fetcher:typeof fetch,signal?:AbortSignal,limit?:number):Promise<PlatformOperationsSnapshot>;
export function exportOperationsCsv(rows:PlatformJob[]):string;
