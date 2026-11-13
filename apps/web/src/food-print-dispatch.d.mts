import type {FoodCompany} from './food-company-access.mjs';
import type {FoodPrintJob} from './food-print-jobs-api.mjs';
import type {TicketPaperSize} from './food-ticket-paper.mjs';
export class FoodDispatchError extends Error{constructor(code:string,status?:number);code:string;status:number}
export function claimFoodPrint(fetcher:typeof fetch,company:FoodCompany,branchId:string,jobId:string,attemptId:string,terminalId:string,manualRetry?:boolean,reason?:string):Promise<{state:'claimed'|'unknown'|'sent_to_socket';replayed:boolean}>;
export function reportFoodPrint(fetcher:typeof fetch,company:FoodCompany,branchId:string,jobId:string,attemptId:string,state:'sent_to_socket'|'unknown'):Promise<{state:'claimed'|'unknown'|'sent_to_socket';replayed:boolean}>;
export function dispatchThermalJob(input:{fetcher:typeof fetch;company:FoodCompany;branchId:string;job:FoodPrintJob;attemptId:string;terminalId:string;paperSize:TicketPaperSize;key:string;port:number;manualRetry?:boolean;reason?:string;printer:typeof import('./food-thermal-agent.mjs').printWithLocalAgent}):Promise<{state:'sent_to_socket';physicalConfirmed:false}>;
