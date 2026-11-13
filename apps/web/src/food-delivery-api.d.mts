import type {FoodCompany} from './food-company-access.mjs';
export class FoodDeliveryError extends Error{constructor(status:number,code?:string);status:number;code:string;}
export type DeliveryState='received'|'preparing'|'ready'|'out_for_delivery'|'delivered'|'cancelled';
export type DeliveryMethod='cash'|'pix'|'card_credit'|'card_debit'|'meal_voucher';
export type DeliveryItem={productId:string;name:string;unitPriceCents:number;quantity:number};
export type DeliveryOrder={id:string;state:DeliveryState;customerName:string;phone:string;address:string;notes:string;totalCents:number;createdAt:string;updatedAt:string;paidAt:string|null;paidMethod:DeliveryMethod|null;items:DeliveryItem[]};
export type DeliveryInput={customerName:string;phone:string;address:string;notes:string;items:{productId:string;quantity:number}[]};
export function validateDeliveryInput(input:unknown):DeliveryInput|null;
export function getFoodDeliveries(fetcher:typeof fetch,company:FoodCompany,branchId:string,signal?:AbortSignal):Promise<{orders:DeliveryOrder[];canManage:boolean}>;
export function createFoodDelivery(fetcher:typeof fetch,company:FoodCompany,branchId:string,input:DeliveryInput,key:string):Promise<{id:string;totalCents:number;replayed:boolean}>;
export function advanceFoodDelivery(fetcher:typeof fetch,company:FoodCompany,branchId:string,orderId:string,state:DeliveryState):Promise<{state:DeliveryState;replayed:boolean}>;
export function receiveFoodDelivery(fetcher:typeof fetch,company:FoodCompany,branchId:string,orderId:string,method:DeliveryMethod):Promise<{amountCents:number;method:DeliveryMethod;replayed:boolean}>;
