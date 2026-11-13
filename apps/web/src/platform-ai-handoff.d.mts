export type PlatformHandoffAction='platform.company.activate'|'platform.provision.retry';
export type PlatformHandoff={version:1;capability:PlatformHandoffAction;title:string;companyName:string;
 tenantId:string;companyId:string;readOnly:true;executed:false;requiresHumanApproval:true;
 authoritativeSource:'platform_operations';status:'blocked'|'reviewable';blockers:string[];steps:string[];destination:string};
export const actionTypes:Readonly<Record<PlatformHandoffAction,{label:string;permission:string;operation:string}>>;
export function buildPlatformHandoff(action:PlatformHandoffAction,
 job:{tenantId:string;companyId:string;companyName:string;tenantStatus:string;state:string},
 readiness?:{readOnly:true;readyForManualApproval:boolean;blockers:string[]}):PlatformHandoff;
