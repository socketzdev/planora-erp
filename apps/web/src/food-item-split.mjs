// Calcula em centavos inteiros/BigInt: taxa proporcional cumulativa, soma exata.
export function itemSplitCents(items,allocations,people,itemCents,feeCents){
  if(!Array.isArray(items)||!Array.isArray(allocations)||!Number.isInteger(people)
    ||people<2||people>30||!Number.isSafeInteger(itemCents)||itemCents<=0
    ||!Number.isSafeInteger(feeCents)||feeCents<0
    ||itemCents+feeCents>10_000_000_000)return null;
  const active=items.filter(item=>item.state!=='cancelled');
  if(!active.length||active.length>200||allocations.length<2||allocations.length>200)return null;
  const byId=new Map(active.map(item=>[item.id,item]));
  if(byId.size!==active.length)return null;
  const qty=new Map(),pair=new Set();
  const subtotals=Array.from({length:people},()=>0n);
  for(const part of allocations){
    if(!part||typeof part.itemId!=='string'||!byId.has(part.itemId)
      ||!Number.isInteger(part.payer)||part.payer<1||part.payer>people
      ||!Number.isInteger(part.quantity)||part.quantity<1||part.quantity>99)return null;
    const key=part.itemId+':'+part.payer;if(pair.has(key))return null;pair.add(key);
    const item=byId.get(part.itemId);
    if(!Number.isSafeInteger(item.unitPriceCents)||item.unitPriceCents<1
      ||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>99)return null;
    qty.set(part.itemId,(qty.get(part.itemId)??0)+part.quantity);
    if(qty.get(part.itemId)>item.quantity)return null;
    subtotals[part.payer-1]+=BigInt(item.unitPriceCents)*BigInt(part.quantity);
  }
  for(const item of active)if(qty.get(item.id)!==item.quantity)return null;
  if(subtotals.reduce((a,b)=>a+b,0n)!==BigInt(itemCents))return null;
  const amounts=[],totalFee=BigInt(feeCents),base=BigInt(itemCents);
  let cumulative=0n,previousFee=0n;
  for(const subtotal of subtotals){
    cumulative+=subtotal;
    const cumulativeFee=cumulative*totalFee/base;
    amounts.push(Number(subtotal+cumulativeFee-previousFee));
    previousFee=cumulativeFee;
  }
  return amounts.every(v=>Number.isSafeInteger(v)&&v>0)
    && amounts.reduce((a,b)=>a+b,0)===itemCents+feeCents?amounts:null;
}
