export class FoodPartialError extends Error{
 constructor(status,code='UNAVAILABLE'){super('Não foi possível consultar os recibos de pagamento.');this.status=status;this.code=code;}
}
const id=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const methods=new Set(['cash','pix','card_credit','card_debit','meal_voucher']);
const endpoint=(company,branchId,tableId)=>
 '/api/tenant-contexts/'+encodeURIComponent(company.tenantId)+
 '/companies/'+encodeURIComponent(company.id)+
 '/branches/'+encodeURIComponent(branchId)+'/food/tables/'+encodeURIComponent(tableId)+'/session/partial-receipts';
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=10_000_000_000;
async function responseJSON(r){
 let data;try{data=await r.json();}catch{throw new FoodPartialError(r.status,'INVALID_RESPONSE');}
 if(!r.ok)throw new FoodPartialError(r.status,typeof data?.code==='string'?data.code:'UNAVAILABLE');
 return data;
}
export async function listFoodPartialReceipts(fetcher,company,branchId,tableId,sessionId,signal){
 if(typeof sessionId!=='string'||!id.test(sessionId))throw new FoodPartialError(400,'INVALID_SESSION_ID');
 const data=await responseJSON(await fetcher(endpoint(company,branchId,tableId)+
 '?sessionId='+encodeURIComponent(sessionId),{credentials:'include',cache:'no-store',signal}));
 if(!data||!['awaiting_bill','closed'].includes(data.state)||!money(data.totalCents)||!money(data.paidCents)
  ||!money(data.remainingCents)||data.paidCents+data.remainingCents!==data.totalCents
  ||!Array.isArray(data.receipts)||data.receipts.length>100
  ||!data.receipts.every(r=>r&&typeof r.id==='string'&&id.test(r.id)&&methods.has(r.method)
    &&money(r.amountCents)&&r.amountCents>0&&typeof r.createdAt==='string'
    &&typeof r.receivedBy==='string'&&(r.reversedAt==null||typeof r.reversedAt==='string')
    &&(r.reversalReason==null||typeof r.reversalReason==='string')))
  throw new FoodPartialError(503,'INVALID_RESPONSE');
 return data;
}
export async function recordFoodPartialReceipt(fetcher,company,branchId,tableId,sessionId,method,amountCents,key){
 if(typeof sessionId!=='string'||!id.test(sessionId)||!methods.has(method)||!money(amountCents)
   ||amountCents<1||typeof key!=='string'||!id.test(key))
  throw new FoodPartialError(400,'INVALID_PAYMENT_INPUT');
 const data=await responseJSON(await fetcher(endpoint(company,branchId,tableId),{
  method:'POST',credentials:'include',cache:'no-store',headers:{'content-type':'application/json','idempotency-key':key},
  body:JSON.stringify({sessionId,method,amountCents})
 }));
 if(!data||!id.test(data.id)||!['awaiting_bill','closed'].includes(data.state)
  ||typeof data.replayed!=='boolean'||!money(data.amountCents)
  ||!money(data.paidCents)||!money(data.remainingCents)||!money(data.totalCents)
  ||data.amountCents!==amountCents||data.paidCents+data.remainingCents!==data.totalCents)
  throw new FoodPartialError(503,'INVALID_RESPONSE');
 return data;
}
export async function reverseFoodPartialReceipt(fetcher,company,branchId,tableId,sessionId,receiptId,reason){
 if(!id.test(sessionId)||!id.test(receiptId)||typeof reason!=='string'
  ||reason.trim().length<8||reason.trim().length>200||/[\u0000-\u001f\u007f]/.test(reason))
  throw new FoodPartialError(400,'INVALID_REVERSAL');
 const data=await responseJSON(await fetcher(
  endpoint(company,branchId,tableId)+'/'+encodeURIComponent(receiptId)+'/reverse',{
   method:'POST',credentials:'include',cache:'no-store',headers:{'content-type':'application/json'},
   body:JSON.stringify({sessionId,reason:reason.trim()})
  }));
 if(!data||data.state!=='reversed'||!id.test(data.id)||typeof data.replayed!=='boolean')
  throw new FoodPartialError(503,'INVALID_RESPONSE');
 return data;
}
