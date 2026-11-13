import type {FoodPrintJob} from './food-print-jobs-api.mjs';
export class ThermalAgentError extends Error{constructor(code:string);code:string;}
export function printWithLocalAgent(fetcher:typeof fetch,job:FoodPrintJob,paperSize:'58'|'80',key:string,port?:number,attemptId?:string):Promise<{state:'sent_to_socket';physicalConfirmed:false}>;
