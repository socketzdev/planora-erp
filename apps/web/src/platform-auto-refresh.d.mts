export declare const PROVISION_ACTIVE_MS: 15000;
export declare const PROVISION_PENDING_MS: 45000;
export type CompanyProgressStatus={
  tenantStatus: 'pending'|'active'|'suspended';
  provisioning: {state:string}|null;
};
export declare function companyProgressInterval(company:CompanyProgressStatus|null):number|null;
export type RefreshConditions={
  visible:boolean; online:boolean; editing:boolean; approving:boolean;
  retrying:boolean; confirming:boolean;
};
export declare function mayRefreshCompanyProgress(conditions:RefreshConditions):boolean;
export declare function safePlatformRefresh(
  callback:()=>void,
  conditions:{visible:boolean;online:boolean;inFlight:boolean;writing:boolean}
):boolean;
