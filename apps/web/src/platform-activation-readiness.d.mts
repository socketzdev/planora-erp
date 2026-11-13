export class ActivationReadinessError extends Error{readonly status:number;readonly code:string;constructor(status:number,code?:string);}
export type ActivationBlocker='TENANT_NOT_PENDING'|'PROFILE_INCOMPLETE'|'PROVISION_JOB_NOT_READY'|'VALIDATION_NOT_COMPLETED'|'OWNER_NOT_ACCEPTED'|'ELIGIBLE_CONTRACT_REQUIRED';
export type ActivationReadiness={
 approvalToken:string;readyForManualApproval:boolean;requiresExplicitApproval:true;readOnly:true;
 tenantStatus:'pending'|'active'|'suspended';commercialState:'none'|'proposed'|'trial'|'manual'|'cancelled';financialProof:'not_verified';
 checkedAt:string;blockers:ActivationBlocker[];
 checks:{profile:boolean;workerValidated:boolean;ownerAccepted:boolean;eligibleContract:boolean;jobAwaitingApproval:boolean};
};
export const blockerLabels:Record<ActivationBlocker,string>;
export function validActivationReadiness(value:unknown):boolean;
export function getActivationReadiness(fetcher:typeof fetch,tenantId:string,companyId:string,signal?:AbortSignal):Promise<ActivationReadiness>;
export type ActivationResult={tenantId:string;companyId:string;status:'active';replayed:boolean;auditRecorded:true};
export function approveActivation(fetcher:typeof fetch,tenantId:string,companyId:string,viewerId:string,
  approvalToken:string,key:string,confirmation:string,signal?:AbortSignal):Promise<ActivationResult>;
