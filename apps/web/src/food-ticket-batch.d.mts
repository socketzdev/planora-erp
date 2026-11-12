import type {FoodSessionItem} from './food-session-api.mjs';
export function selectTicketItems(items:FoodSessionItem[],itemIds?:string[]|null):FoodSessionItem[];
export function buildTicketBatch(previousDraftIds:string[],confirmedItems:FoodSessionItem[],serverSentCount:number):string[]|null;
