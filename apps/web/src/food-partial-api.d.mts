import type {FoodCompany} from './food-company-access.mjs';
import type {FoodPaymentMethod} from './food-session-api.mjs';
export class FoodPartialError extends Error{constructor(status:number,code?:string);status:number;code:string}
export type FoodPartialReceipt={id:string;method:FoodPaymentMethod;amountCents:number;createdAt:string;receivedBy:string;reversedAt:string|null;reversalReason:string|null;reversedBy:string|null};
export type FoodPartialState={state:'awaiting_bill'|'closed';totalCents:number;paidCents:number;remainingCents:number;receipts:FoodPartialReceipt[]};
export type FoodPartialWrite={id:string;state:'awaiting_bill'|'closed';amountCents:number;paidCents:number;remainingCents:number;totalCents:number;replayed:boolean};
export function listFoodPartialReceipts(fetcher:typeof fetch,company:FoodCompany,branchId:string,tableId:string,sessionId:string,signal?:AbortSignal):Promise<FoodPartialState>;
export function recordFoodPartialReceipt(fetcher:typeof fetch,company:FoodCompany,branchId:string,tableId:string,sessionId:string,method:FoodPaymentMethod,amountCents:number,key:string):Promise<FoodPartialWrite>;
export function reverseFoodPartialReceipt(fetcher:typeof fetch,company:FoodCompany,branchId:string,tableId:string,sessionId:string,receiptId:string,reason:string):Promise<{id:string;state:'reversed';replayed:boolean;paidCents?:number;remainingCents?:number;totalCents?:number}>;
