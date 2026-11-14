export function pendingFoodAddScope(company:{tenantId:string;id:string},branchId:string,tableId:string,sessionId:string,productId:string):string;
export function prepareFoodPendingAdd(storage:Pick<Storage,'getItem'|'setItem'>,scope:string,payload:string,newKey:()=>string):{key:string;replayed:boolean};
export function clearFoodPendingAdd(storage:Pick<Storage,'getItem'|'removeItem'>,scope:string,key:string):boolean;
export function prepareFoodPendingPartial(storage:Pick<Storage,'getItem'|'setItem'>,scope:string,payload:string,newKey:()=>string):{key:string;replayed:boolean};
export function clearFoodPendingPartial(storage:Pick<Storage,'getItem'|'removeItem'>,scope:string,key:string):boolean;
