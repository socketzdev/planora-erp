import type {ServerResponse} from 'node:http';
import {accessHandled,fail,respond,userFor,uuid,withContext} from '../auth/tenant-context';
import {checkFoodResource,requireFoodManager} from './access';
import {ids,readJson,onlyKeys,sqlError,type Service,type SessionRequest} from './session-shared';
type TableReq=SessionRequest&{params:SessionRequest['params']&{tableId:string;receiptId?:string}};
type RefundReq=SessionRequest&{params:SessionRequest['params']&{paymentId:string}};
type Scope={tenantId:string;companyId:string;branchId:string};
const methods=new Set(['cash','pix','card_credit','card_debit','meal_voucher']);
const validAmount=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)
 &&v>=1&&v<=10000000000;
const validReason=(v:unknown):v is string=>typeof v==='string'
 &&v.trim().length>=8&&v.trim().length<=120&&!/[\u0000-\u001f\u007f]/.test(v);
function table(req:TableReq){
 const scope=ids(req.params),tableId=req.params.tableId.toLowerCase();
 return scope&&uuid.test(tableId)?{...scope,tableId}:null;
}
function mapped(result:Record<string,unknown>|null){
 if(!result)return {status:404,code:'NOT_FOUND'};
 const codes:Record<string,{status:number;code:string}>={
  forbidden:{status:403,code:'FORBIDDEN'},not_found:{status:404,code:'NOT_FOUND'},
  invalid:{status:400,code:'INVALID_PAYMENT'},bill_required:{status:409,code:'BILL_REQUIRED'},
  pending_drafts:{status:409,code:'PENDING_DRAFTS'},empty_session:{status:409,code:'EMPTY_SESSION'},
  receipt_limit:{status:409,code:'RECEIPT_LIMIT'},overpayment:{status:409,code:'OVERPAYMENT'},
  idempotency_conflict:{status:409,code:'IDEMPOTENCY_CONFLICT'},receipt_reversed:{status:409,code:'RECEIPT_REVERSED'},
  already_closed:{status:409,code:'SESSION_CLOSED'},shift_required:{status:409,code:'CASH_SHIFT_REQUIRED'},
  insufficient_cash:{status:409,code:'INSUFFICIENT_CASH'},over_refund:{status:409,code:'OVER_REFUND'}
 };
 return typeof result.error==='string'?codes[result.error]??{status:503,code:'PAYMENT_UNAVAILABLE'}:null;
}
async function act(req:SessionRequest,res:ServerResponse,service:Service,origin:string,
 scope:Scope,resource:'partial'|'refund',sql:string,args:unknown[]){
 if(req.headers.origin!==origin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
 const identity=await userFor(req,res,service);
 if(identity===accessHandled){req.resume();return;}
 if(!identity){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
 const row=await withContext(service.pool,identity,scope.tenantId,async client=>{
  if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,resource))return null;
  await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
  return (await client.query<{result:Record<string,unknown>}>(sql,args)).rows[0]?.result??null;
 });
 const error=mapped(row);
 if(error)return respond(res,error.status,{code:error.code,...(typeof row?.remainingCents==='number'?{remainingCents:row.remainingCents}:{})});
 if(!row||typeof row.replayed!=='boolean'||typeof row.state!=='string')
  return respond(res,503,{code:'INVALID_PAYMENT_RESPONSE'});
 return respond(res,200,row);
}
export async function listFoodPartialReceipts(req:TableReq,res:ServerResponse,service:Service):Promise<void>{
 try{
  const identity=await userFor(req,res,service);
  if(identity===accessHandled)return;
  if(!identity)return respond(res,401,{code:'UNAUTHENTICATED'});
  const s=table(req);if(!s)return respond(res,404,{code:'NOT_FOUND'});
  const query=new URL(req.url??'/','http://localhost').searchParams;
  const sessionId=query.get('sessionId')?.toLowerCase()??'';
  if(!uuid.test(sessionId)||[...query.keys()].some(k=>k!=='sessionId'))
   return respond(res,400,{code:'INVALID_SESSION_ID'});
  const result=await withContext(service.pool,identity,s.tenantId,async client=>{
   if(!await checkFoodResource(client,s.tenantId,s.companyId,s.branchId,'partial'))return null;
   await requireFoodManager(client,s.tenantId,s.companyId,s.branchId);
   const session=(await client.query<{state:string;totalCents:string}>(
    'SELECT s.state,(s.bill_item_cents+(s.bill_item_cents*CASE WHEN s.fee_waived THEN 0 ELSE s.bill_fee_percent END+50)/100)::text AS "totalCents" '+
    'FROM public.food_table_session s WHERE s.tenant_id=$1 AND s.company_id=$2 AND s.branch_id=$3 AND s.table_id=$4 AND s.id=$5 AND s.bill_item_cents IS NOT NULL',
    [s.tenantId,s.companyId,s.branchId,s.tableId,sessionId])).rows[0];
   if(!session)return null;
   const receipts=(await client.query<{id:string;method:string;amountCents:string;createdAt:string;reversedAt:string|null;reversalReason:string|null}>(
    'SELECT id,method,amount_cents::text AS "amountCents",created_at AS "createdAt",reversed_at AS "reversedAt",reversal_reason AS "reversalReason" '+
    'FROM public.food_session_partial_receipt WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND session_id=$4 ORDER BY created_at,id LIMIT 50',
    [s.tenantId,s.companyId,s.branchId,sessionId])).rows;
   const totalCents=Number(session.totalCents);
   const paidCents=receipts.reduce((n,x)=>n+(x.reversedAt===null?Number(x.amountCents):0),0);
   return {state:session.state,totalCents,paidCents,remainingCents:Math.max(0,totalCents-paidCents),
     receipts:receipts.map(x=>({...x,amountCents:Number(x.amountCents)})),canManage:true};
  });
  return result?respond(res,200,result):respond(res,404,{code:'NOT_FOUND'});
 }catch(error){const m=sqlError(error);return m?respond(res,m.status,{code:m.code}):fail(res,error);}
}
export async function recordFoodPartialReceipt(req:TableReq,res:ServerResponse,service:Service,origin:string):Promise<void>{
 try{
  const s=table(req);if(!s){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
  if(req.headers.origin!==origin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  const key=req.headers['idempotency-key'];
  if(typeof key!=='string'||!uuid.test(key)){req.resume();return respond(res,400,{code:'INVALID_IDEMPOTENCY_KEY'});}
  const body=await readJson(req,res);if(!body)return;
  if(!onlyKeys(body,['sessionId','method','amountCents'])||Object.keys(body).length!==3
   ||typeof body.sessionId!=='string'||!uuid.test(body.sessionId)
   ||typeof body.method!=='string'||!methods.has(body.method)||!validAmount(body.amountCents))
   return respond(res,400,{code:'INVALID_PAYMENT'});
  await act(req,res,service,origin,s,'partial',
   'SELECT public.food_record_partial_receipt($1,$2,$3,$4,$5,$6,$7,$8) AS result',
   [s.tenantId,s.companyId,s.branchId,s.tableId,body.sessionId.toLowerCase(),
    body.method,body.amountCents,key.toLowerCase()]);
 }catch(error){const m=sqlError(error);return m?respond(res,m.status,{code:m.code}):fail(res,error);}
}
export async function reverseFoodPartialReceipt(req:TableReq,res:ServerResponse,service:Service,origin:string):Promise<void>{
 try{
  const s=table(req),receiptId=req.params.receiptId?.toLowerCase()??'';
  if(!s||!uuid.test(receiptId)){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
  if(req.headers.origin!==origin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  const body=await readJson(req,res);if(!body)return;
  if(!onlyKeys(body,['sessionId','reason'])||Object.keys(body).length!==2
    ||typeof body.sessionId!=='string'||!uuid.test(body.sessionId)||!validReason(body.reason))
    return respond(res,400,{code:'INVALID_PAYMENT'});
  await act(req,res,service,origin,s,'partial',
   'SELECT public.food_reverse_partial_receipt($1,$2,$3,$4,$5,$6,$7) AS result',
   [s.tenantId,s.companyId,s.branchId,s.tableId,body.sessionId.toLowerCase(),receiptId,body.reason.trim()]);
 }catch(error){const m=sqlError(error);return m?respond(res,m.status,{code:m.code}):fail(res,error);}
}
export async function listFoodPaymentRefunds(req:RefundReq,res:ServerResponse,service:Service):Promise<void>{
 try{
  const identity=await userFor(req,res,service);
  if(identity===accessHandled)return;
  if(!identity)return respond(res,401,{code:'UNAUTHENTICATED'});
  const s=ids(req.params),paymentId=req.params.paymentId.toLowerCase();
  if(!s||!uuid.test(paymentId))return respond(res,404,{code:'NOT_FOUND'});
  const result=await withContext(service.pool,identity,s.tenantId,async client=>{
   if(!await checkFoodResource(client,s.tenantId,s.companyId,s.branchId,'refund'))return null;
   await requireFoodManager(client,s.tenantId,s.companyId,s.branchId);
   const payment=(await client.query<{method:string;amountCents:string}>(
     'SELECT method,amount_cents::text AS "amountCents" FROM public.food_payment WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND id=$4',
     [s.tenantId,s.companyId,s.branchId,paymentId])).rows[0];
   if(!payment)return null;
   const refunds=(await client.query<{id:string;method:string;amountCents:string;reason:string;createdAt:string}>(
     'SELECT id,method,amount_cents::text AS "amountCents",reason,created_at AS "createdAt" FROM public.food_payment_refund '+
     'WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND payment_id=$4 ORDER BY created_at,id LIMIT 100',
     [s.tenantId,s.companyId,s.branchId,paymentId])).rows;
   const split=(await client.query<{method:string;amountCents:string}>(
     'SELECT method,SUM(amount_cents)::text AS "amountCents" FROM public.food_payment_split '+
     'WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND payment_id=$4 GROUP BY method',
     [s.tenantId,s.companyId,s.branchId,paymentId])).rows;
   const grossCents=Number(payment.amountCents);
   const refundedCents=refunds.reduce((n,x)=>n+Number(x.amountCents),0);
   return {paymentId,grossCents,refundedCents,netCents:grossCents-refundedCents,
     originalMethods:payment.method==='mixed'?split.map(x=>({...x,amountCents:Number(x.amountCents)}))
       :[{method:payment.method,amountCents:grossCents}],
     refunds:refunds.map(x=>({...x,amountCents:Number(x.amountCents)}))};
  });
  return result?respond(res,200,result):respond(res,404,{code:'NOT_FOUND'});
 }catch(error){const m=sqlError(error);return m?respond(res,m.status,{code:m.code}):fail(res,error);}
}
export async function refundFoodPayment(req:RefundReq,res:ServerResponse,service:Service,origin:string):Promise<void>{
 try{
  const s=ids(req.params),paymentId=req.params.paymentId.toLowerCase();
  if(!s||!uuid.test(paymentId)){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
  if(req.headers.origin!==origin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  const key=req.headers['idempotency-key'];
  if(typeof key!=='string'||!uuid.test(key)){req.resume();return respond(res,400,{code:'INVALID_IDEMPOTENCY_KEY'});}
  const body=await readJson(req,res);if(!body)return;
  if(!onlyKeys(body,['method','amountCents','reason'])||Object.keys(body).length!==3
    ||typeof body.method!=='string'||!methods.has(body.method)
    ||!validAmount(body.amountCents)||!validReason(body.reason))
    return respond(res,400,{code:'INVALID_REFUND'});
  await act(req,res,service,origin,s,'refund',
   'SELECT public.food_refund_payment($1,$2,$3,$4,$5,$6,$7,$8) AS result',
   [s.tenantId,s.companyId,s.branchId,paymentId,body.method,
    body.amountCents,body.reason.trim(),key.toLowerCase()]);
 }catch(error){const m=sqlError(error);return m?respond(res,m.status,{code:m.code}):fail(res,error);}
}
