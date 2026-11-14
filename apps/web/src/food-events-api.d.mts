import type {FoodCompany} from './food-company-access.mjs';
export function foodEventUrl(company:FoodCompany,branchId:string):string;
export function foodEventCursor(value:unknown):string|null;
export function foodReconnectDelay(attempt:number,jitter?:number):number;
