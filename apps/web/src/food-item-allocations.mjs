// Mantém a soma das quantidades sempre igual ao número de unidades do item.
export function payerCounts(draft, itemId, quantity, people){
  if(!Number.isInteger(quantity)||quantity<1||quantity>99
    ||!Number.isInteger(people)||people<2||people>30)return [];
  const stored=draft?.[itemId];
  const counts=Array.from({length:people},(_,i)=>{
    const raw=stored?.[i+1]??(stored?0:i===0?quantity:0);
    return Number.isInteger(raw)?Math.min(quantity,Math.max(0,raw)):0;
  });
  let sum=counts.reduce((s,n)=>s+n,0);
  if(sum<quantity)counts[0]+=quantity-sum;
  if(sum>quantity){
    let extra=sum-quantity;
    for(let i=counts.length-1;i>=0&&extra>0;i--){
      const cut=Math.min(extra,counts[i]);counts[i]-=cut;extra-=cut;
    }
  }
  return counts;
}
export function assignPayerQuantity(draft,itemId,quantity,people,payer,value){
  if(!Number.isInteger(payer)||payer<1||payer>people
    ||!Number.isInteger(value)||value<0||value>quantity)return draft;
  const prior=payerCounts(draft,itemId,quantity,people);
  if(prior.length!==people)return draft;
  const result=Array(people).fill(0);
  result[payer-1]=value;
  let spare=quantity-value;
  // Preservar pagantes já configurados; pessoa 1 absorve apenas o restante.
  // Assim adicionar uma unidade à pessoa 3 não apaga a unidade da pessoa 2.
  const order=[...Array.from({length:people-1},(_,i)=>i+1),0];
  for(const i of order){
    if(i===payer-1)continue;
    const amount=Math.min(prior[i],spare);
    result[i]=amount;spare-=amount;
  }
  if(spare>0){
    const fallback=payer===1?1:0;result[fallback]+=spare;
  }
  const row=Object.fromEntries(result.map((count,i)=>[i+1,count]).filter(([,n])=>n>0));
  return {...draft,[itemId]:row};
}
export function itemAllocations(items,draft,people){
  if(!Array.isArray(items))return null;
  const result=[];
  for(const item of items){
    if(!item||typeof item.id!=='string')return null;
    const counts=payerCounts(draft,item.id,item.quantity,people);
    if(counts.length!==people)return null;
    for(let i=0;i<people;i++)if(counts[i]>0)result.push({
      itemId:item.id,payer:i+1,quantity:counts[i]
    });
    if(result.length>200)return null;
  }
  return result;
}
