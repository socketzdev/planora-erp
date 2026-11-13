export type ItemSplitLine={id:string;state:string;unitPriceCents:number;quantity:number};
export type ItemAllocation={itemId:string;payer:number;quantity:number};
export function itemSplitCents(items:ItemSplitLine[],allocations:ItemAllocation[],
  people:number,itemCents:number,feeCents:number):number[]|null;
