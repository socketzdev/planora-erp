export type PayerDraft=Record<string,Record<number,number>>;
export type Allocation={itemId:string;payer:number;quantity:number};
export function payerCounts(draft:PayerDraft,itemId:string,quantity:number,people:number):number[];
export function assignPayerQuantity(draft:PayerDraft,itemId:string,quantity:number,people:number,payer:number,value:number):PayerDraft;
export function itemAllocations(items:{id:string;quantity:number}[],draft:PayerDraft,people:number):Allocation[]|null;
