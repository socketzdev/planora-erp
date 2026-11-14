import type {FoodCompany} from './food-company-access.mjs';
export class FoodCashError extends Error{constructor(status:number,code?:string);status:number;code:string;}
export type CashShift={id:string;status:'open'|'closed';openingCashCents:number;recordedCashCents:number;supplyCents:number;withdrawCents:number;refundCents?:number;expectedCashCents:number;countedCashCents:number|null;differenceCents:number|null;openedAt:string;closedAt:string|null;openedBy:string;closedBy:string|null};
export function parseCashCents(input:string):number|null;
export function getCashShifts(fetcher:typeof fetch,company:FoodCompany,branchId:string,signal?:AbortSignal):Promise<{shifts:CashShift[];canManage:true}>;
export function openCashShift(fetcher:typeof fetch,company:FoodCompany,branchId:string,openingCashCents:number,key:string):Promise<{id:string;status:'open'|'closed';replayed:boolean}>;
export function moveCashShift(fetcher:typeof fetch,company:FoodCompany,branchId:string,shiftId:string,kind:'sangria'|'suprimento',amountCents:number,note:string,key:string):Promise<{id:string;expectedCashCents:number;replayed:boolean}>;
export function closeCashShift(fetcher:typeof fetch,company:FoodCompany,branchId:string,shiftId:string,countedCashCents:number):Promise<{replayed:boolean;totals:CashShift}>;
