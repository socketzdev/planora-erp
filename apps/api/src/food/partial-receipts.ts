import type {ServerResponse} from 'node:http';
import {accessHandled,fail,respond,userFor,uuid,withContext} from '../auth/tenant-context';
import {checkFoodResource,requireFoodManager} from './access';
import {ids,readJson,onlyKeys,sqlError,type Service,type TableRequest} from './session-shared';

type ReceiptRequest=TableRequest&{params:TableRequest['params']&{receiptId:string}};
const methodNames=new Set(['cash','pix','card_credit','card_debit','meal_voucher']);
function path(req:TableRequest){
 const scoped=ids(req.params),tableId=req.params.tableId.toLowerCase();
 return scoped&&uuid.test(tableId)?{...scoped,tableId}:null;
}
function errorMapping(v:Record<string,unknown>|null){
 switch(v?.error){
  case 'forbidden':return [403,'FORBIDDEN'] as const;
  case 'not_found':return [404,'NOT_FOUND'] as const;
  case 'invalid':return [400,'INVALID_PARTIAL_RECEIPT'] as const;
  case 'bill_required':return [409,'BILL_REQUIRED'] as const;
  case 'pending_drafts':return [409,'PENDING_DRAFTS'] as const;
  case 'empty_session':return [409,'EMPTY_SESSION'] as const;
  case 'receipt_limit':return [409,'RECEIPT_LIMIT'] as const;
  case 'overpayment':return [409,'OVERPAYMENT'] as const;
  case 'cash_shift_required':return [409,'CASH_SHIFT_REQUIRED'] as const;
  case 'insufficient_cash':return [409,'INSUFFICIENT_CASH'] as const;
  case 'reversal_conflict':return [409,'REVERSAL_CONFLICT'] as const;
  case 'receipt_reversed':return [409,'RECEIPT_REVERSED'] as const;
  case 'session_closed':return [409,'SESSION_CLOSED'] as const;
  case 'idempotency_conflict':return [409,'IDEMPOTENCY_CONFLICT'] as const;
 }
 return null;
}
function respondWrite(res:ServerResponse,v:Record<string,unknown>|null,operation:'receipt'|'reverse'){
 if(!v)return respond(res,404,{code:'NOT_FOUND'});
 const mapped=errorMapping(v);
 if(mapped)return respond(res,mapped[0],{code:mapped[1],...(v.remainingCents!=null?{remainingCents:Number(v.remainingCents)}:{})});
 if(operation==='receipt'){
  if(!uuid.test(String(v.id))||!['awaiting_bill','closed'].includes(String(v.state))
      ||typeof v.replayed!=='boolean'||!Number.isSafeInteger(Number(v.amountCents))
      ||!Number.isSafeInteger(Number(v.paidCents))||!Number.isSafeInteger(Number(v.remainingCents)))
    return respond(res,503,{code:'INVALID_PAYMENT_RESPONSE'});
 }else if(v.state!=='reversed'||typeof v.replayed!=='boolean')
  return respond(res,503,{code:'INVALID_PAYMENT_RESPONSE'});
 return respond(res,200,v);
}
export async function getPartialReceipts(req:TableRequest,res:ServerResponse,service:Service):Promise<void>{
 try{
  const scope=path(req);
  if(!scope)return respond(res,404,{code:'NOT_FOUND'});
  const q=new URL(req.url??'/','http://localhost').searchParams;
  if([...q.keys()].length!==1||!uuid.test(q.get('sessionId')??''))
    return respond(res,400,{code:'INVALID_SESSION_ID'});
  const sessionId=q.get('sessionId')!.toLowerCase();
  const actor=await userFor(req,res,service);
  if(actor===accessHandled)return;
  if(!actor)return respond(res,401,{code:'UNAUTHENTICATED'});
  const result=await withContext(service.pool,actor,scope.tenantId,async client=>{
   if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'partial'))return null;
   await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
   const s=(await client.query<{state:string;itemCents:string;feePercent:number;waived:boolean}>(
    `SELECT state,bill_item_cents AS "itemCents",bill_fee_percent AS "feePercent",fee_waived AS waived
     FROM public.food_table_session WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3
       AND table_id=$4 AND id=$5`,
    [scope.tenantId,scope.companyId,scope.branchId,scope.tableId,sessionId])).rows[0];
   if(!s||s.itemCents===null)return null;
   const rows=(await client.query(
    `SELECT r.id,r.method,r.amount_cents AS "amountCents",r.created_at AS "createdAt",
      u.name AS "receivedBy",r.reversed_at AS "reversedAt",r.reversal_reason AS "reversalReason",
      a.name AS "reversedBy"
     FROM public.food_session_partial_receipt r JOIN public."user" u ON u.id=r.actor
     LEFT JOIN public."user" a ON a.id=r.reversed_by
     WHERE r.tenant_id=$1 AND r.company_id=$2 AND r.branch_id=$3 AND r.session_id=$4
     ORDER BY r.created_at,r.id LIMIT 100`,[scope.tenantId,scope.companyId,scope.branchId,sessionId])).rows;
   const total=Number(s.itemCents)+Math.floor((Number(s.itemCents)*(s.waived?0:Number(s.feePercent))+50)/100);
   const paid=rows.filter(x=>!x.reversedAt).reduce((sum,x)=>sum+Number(x.amountCents),0);
   return {state:s.state,totalCents:total,paidCents:paid,
     remainingCents:Math.max(0,total-paid),receipts:rows.map(x=>({...x,amountCents:Number(x.amountCents)}))};
  });
  return result?respond(res,200,result):respond(res,404,{code:'NOT_FOUND'});
 }catch(err){const mapped=sqlError(err);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,err);}
}
export async function recordPartialReceipt(req:TableRequest,res:ServerResponse,service:Service,origin:string):Promise<void>{
 if(req.headers.origin!==origin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
 try{
  const scope=path(req);
  if(!scope){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
  const key=req.headers['idempotency-key'];
  if(typeof key!=='string'||!uuid.test(key)){req.resume();return respond(res,400,{code:'INVALID_IDEMPOTENCY_KEY'});}
  const body=await readJson(req,res);
  if(!body)return;
  const sessionId=typeof body.sessionId==='string'?body.sessionId.toLowerCase():'';
  if(!onlyKeys(body,['sessionId','method','amountCents'])||Object.keys(body).length!==3
    ||!uuid.test(sessionId)||!methodNames.has(String(body.method))
    ||typeof body.amountCents!=='number'||!Number.isSafeInteger(body.amountCents)
    ||body.amountCents<1||body.amountCents>10_000_000_000)
   return respond(res,400,{code:'INVALID_PARTIAL_RECEIPT'});
  const user=await userFor(req,res,service);
  if(user===accessHandled)return;
  if(!user)return respond(res,401,{code:'UNAUTHENTICATED'});
  const data=await withContext(service.pool,user,scope.tenantId,async client=>{
   if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'partial'))return null;
   await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
   return (await client.query<{result:Record<string,unknown>}>(
    'SELECT public.food_record_partial_receipt($1,$2,$3,$4,$5,$6,$7,$8) AS result',
    [scope.tenantId,scope.companyId,scope.branchId,scope.tableId,sessionId,body.method,body.amountCents,key.toLowerCase()])).rows[0]?.result??null;
  });
  return respondWrite(res,data,'receipt');
 }catch(err){const mapped=sqlError(err);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,err);}
}
export async function reversePartialReceipt(req:ReceiptRequest,res:ServerResponse,service:Service,origin:string):Promise<void>{
 if(req.headers.origin!==origin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
 try{
  const scope=path(req),receiptId=req.params.receiptId.toLowerCase();
  if(!scope||!uuid.test(receiptId)){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
  const body=await readJson(req,res);
  if(!body)return;
  const sessionId=typeof body.sessionId==='string'?body.sessionId.toLowerCase():'';
  if(!onlyKeys(body,['sessionId','reason'])||Object.keys(body).length!==2
     ||!uuid.test(sessionId)||typeof body.reason!=='string'
     ||body.reason.trim().length<8||body.reason.trim().length>200
     ||/[\u0000-\u001f\u007f]/.test(body.reason))
    return respond(res,400,{code:'INVALID_REVERSAL'});
  const user=await userFor(req,res,service);
  if(user===accessHandled)return;
  if(!user)return respond(res,401,{code:'UNAUTHENTICATED'});
  const data=await withContext(service.pool,user,scope.tenantId,async client=>{
    if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'partial'))return null;
    await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
    return (await client.query<{result:Record<string,unknown>}>(
     'SELECT public.food_reverse_partial_receipt($1,$2,$3,$4,$5,$6,$7) AS result',
     [scope.tenantId,scope.companyId,scope.branchId,scope.tableId,sessionId,receiptId,(body.reason as string).trim()])).rows[0]?.result??null;
  });
  return respondWrite(res,data,'reverse');
 }catch(err){const mapped=sqlError(err);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,err);}
}
