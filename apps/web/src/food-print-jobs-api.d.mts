export class FoodPrintError extends Error { constructor(status: number, code?: string); status:number; code:string; }
export type FoodPrintItem = { id:string; name:string; quantity:number; notes:string };
export type FoodPrintJob = {
  id:string;sessionId:string;tableId:string;createdAt:string;createdBy:string;
  dispatchStatus?:'claimed'|'sent_to_socket'|'unknown'|null;dispatchAttemptId?:string|null;dispatchedAt?:string|null;retryCount?:number|null;
  payload:{sessionId:string;tableId:string;tableName:string;tableArea:string;openedBy:string;items:FoodPrintItem[];delivery?:{customerName:string;phone:string;address:string;notes?:string}};
};
export function validPrintJob(value:unknown):boolean;
export function getFoodPrintJobs(fetcher:typeof fetch,company:import('./food-company-access.mjs').FoodCompany,branchId:string,signal?:AbortSignal):Promise<{jobs:FoodPrintJob[];pendingCount:number}>;
export function confirmFoodPrintJob(fetcher:typeof fetch,company:import('./food-company-access.mjs').FoodCompany,branchId:string,jobId:string):Promise<{state:'confirmed';replayed:boolean}>;
