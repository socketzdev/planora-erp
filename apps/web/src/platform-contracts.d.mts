export type ContractStatus='proposed'|'trial'|'manual'|'cancelled';
export type EffectiveContractStatus=ContractStatus|'expired';
export type ContractDraft={tenantId:string;companyId:string;planId:string;status:ContractStatus;trialDays:number|null;expectedVersion:number};
export type CompanyContract={tenantId:string;companyId:string;companyName:string;
  planId:string;planName:string;priceCents:number;currency:'BRL';billingPeriod:'monthly'|'yearly';
  status:ContractStatus;effectiveStatus:EffectiveContractStatus;trialEndsAt:string|null;
  version:number;createdAt:string;updatedAt:string};
export type ContractSnapshot={serverTime:string;summary:{total:number;proposed:number;trial:number;expired:number;manual:number;cancelled:number};
  contracts:CompanyContract[];events:{id:string;tenantId:string;companyId:string;companyName:string;
    action:'assigned'|'updated';fromStatus:ContractStatus|null;toStatus:ContractStatus;planId:string;version:number;changedAt:string}[]};
export type CompanyChoice={id:string;tenantId:string;name:string};
export class CommercialContractsError extends Error{readonly status:number;readonly code:string;constructor(status:number,code?:string);}
export function validContract(value:unknown):value is CompanyContract;
export function validContractSnapshot(value:unknown):value is ContractSnapshot;
export function validateContractDraft(value:unknown):ContractDraft|null;
export function getCommercialContracts(fetcher:typeof fetch,signal?:AbortSignal,limit?:number):Promise<ContractSnapshot>;
export function saveCommercialContract(fetcher:typeof fetch,draft:ContractDraft,viewerId:string,key:string):Promise<{contract:CompanyContract;replayed:boolean}>;
export function searchCompanyForContract(fetcher:typeof fetch,query?:string,signal?:AbortSignal):Promise<CompanyChoice[]>;
