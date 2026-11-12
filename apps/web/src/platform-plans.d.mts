export type PlanState='draft'|'published'|'archived';
export type BillingPeriod='monthly'|'yearly';
export type CommercialPlan={id:string;code:string;name:string;description:string;priceCents:number;
  currency:'BRL';billingPeriod:BillingPeriod;state:PlanState;version:number;createdAt:string;updatedAt:string};
export type PlanDraft={id:string|null;code:string;name:string;description:string;priceCents:number;
  billingPeriod:BillingPeriod;state:PlanState;expectedVersion:number};
export type PlanSnapshot={serverTime:string;plans:CommercialPlan[];summary:{total:number;draft:number;published:number;archived:number};
  events:{id:string;planId:string;planName:string;action:'created'|'updated';version:number;changedAt:string}[]};
export class CommercialPlansError extends Error{readonly status:number;readonly code:string;constructor(status:number,code?:string);}
export function validPlan(value:unknown):value is CommercialPlan;
export function validPlanSnapshot(value:unknown):value is PlanSnapshot;
export function validatePlanDraft(value:unknown):PlanDraft|null;
export function getCommercialPlans(fetcher:typeof fetch,signal?:AbortSignal):Promise<PlanSnapshot>;
export function saveCommercialPlan(fetcher:typeof fetch,draft:PlanDraft,viewerId:string,idempotencyKey:string):Promise<{plan:CommercialPlan;replayed:boolean}>;
