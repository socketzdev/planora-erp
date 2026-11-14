export class FoodCashError extends Error{
  constructor(status,code='UNAVAILABLE'){super('Não foi possível confirmar a operação de caixa.');this.status=status;this.code=code;}
}
const endpoint=(company,branchId)=>'/api/tenant-contexts/'+encodeURIComponent(company.tenantId)+
 '/companies/'+encodeURIComponent(company.id)+'/branches/'+encodeURIComponent(branchId)+'/food/cash-shifts';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cents=(value,allowZero=false)=>typeof value==='number'&&Number.isSafeInteger(value)
 &&value<=10_000_000_000&&(allowZero?value>=0:value>=1);
export function parseCashCents(value){
  const text=String(value??'').trim();
  if(!/^\d{1,8}(?:,\d{1,2})?$/.test(text))return null;
  const [whole,decimal='']=text.split(',');
  const amount=Number(whole)*100+Number(decimal.padEnd(2,'0'));
  return cents(amount,true)?amount:null;
}
const validShift=shift=>{
  if(!shift||typeof shift!=='object'||!uuid.test(shift.id)||!['open','closed'].includes(shift.status)
    ||typeof shift.openedAt!=='string'||typeof shift.openedBy!=='string')return false;
  for(const f of ['openingCashCents','recordedCashCents','supplyCents','withdrawCents','expectedCashCents'])
    if(!cents(shift[f],true))return false;
  if(shift.refundCents!=null&&!cents(shift.refundCents,true))return false;
  if(shift.expectedCashCents!==shift.openingCashCents+shift.recordedCashCents+
    shift.supplyCents-shift.withdrawCents-(shift.refundCents??0))return false;
  if(shift.status==='open')return shift.closedAt===null&&shift.closedBy===null
    &&shift.countedCashCents===null&&shift.differenceCents===null;
  return typeof shift.closedAt==='string'&&typeof shift.closedBy==='string'
    &&cents(shift.countedCashCents,true)&&Number.isSafeInteger(shift.differenceCents)
    &&shift.differenceCents===shift.countedCashCents-shift.expectedCashCents;
};
async function json(response){
  let data;try{data=await response.json();}catch{throw new FoodCashError(response.status);}
  if(!response.ok)throw new FoodCashError(response.status,typeof data?.code==='string'?data.code:'UNAVAILABLE');
  return data;
}
export async function getCashShifts(fetcher,company,branchId,signal){
  const data=await json(await fetcher(endpoint(company,branchId),{
    credentials:'include',cache:'no-store',signal}));
  if(!data||data.canManage!==true||!Array.isArray(data.shifts)
    ||data.shifts.length>20||!data.shifts.every(validShift))
    throw new FoodCashError(503,'INVALID_RESPONSE');
  return data;
}
export async function openCashShift(fetcher,company,branchId,openingCashCents,key){
  if(!cents(openingCashCents,true)||!uuid.test(key))throw new FoodCashError(400,'INVALID_CASH_OPERATION');
  const data=await json(await fetcher(endpoint(company,branchId),{
    method:'POST',credentials:'include',cache:'no-store',
    headers:{'content-type':'application/json','idempotency-key':key},
    body:JSON.stringify({openingCashCents})
  }));
  if(!data||!uuid.test(data.id)||typeof data.replayed!=='boolean'
    ||!['open','closed'].includes(data.status))throw new FoodCashError(503,'INVALID_RESPONSE');
  return data;
}
export async function moveCashShift(fetcher,company,branchId,shiftId,kind,amountCents,note,key){
  if(!uuid.test(shiftId)||!uuid.test(key)||!['sangria','suprimento'].includes(kind)
    ||!cents(amountCents)||typeof note!=='string'||note.length>120||/[\u0000-\u001f\u007f]/.test(note))
    throw new FoodCashError(400,'INVALID_CASH_OPERATION');
  const data=await json(await fetcher(endpoint(company,branchId)+'/'+encodeURIComponent(shiftId)+'/movements',{
    method:'POST',credentials:'include',cache:'no-store',
    headers:{'content-type':'application/json','idempotency-key':key},
    body:JSON.stringify({kind,amountCents,note})
  }));
  if(!data||!uuid.test(data.id)||!cents(data.expectedCashCents,true)
    ||typeof data.replayed!=='boolean')throw new FoodCashError(503,'INVALID_RESPONSE');
  return data;
}
export async function closeCashShift(fetcher,company,branchId,shiftId,countedCashCents){
  if(!uuid.test(shiftId)||!cents(countedCashCents,true))
    throw new FoodCashError(400,'INVALID_CASH_OPERATION');
  const data=await json(await fetcher(endpoint(company,branchId)+'/'+encodeURIComponent(shiftId)+'/close',{
    method:'POST',credentials:'include',cache:'no-store',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({countedCashCents})
  }));
  if(!data||typeof data.replayed!=='boolean'||!validShift(data.totals)
    ||data.totals.status!=='closed'||data.totals.countedCashCents!==countedCashCents)
    throw new FoodCashError(503,'INVALID_RESPONSE');
  return data;
}
