import type {IncomingMessage,ServerResponse} from 'node:http';
import {accessHandled,fail,respond,userFor,uuid,withContext} from '../auth/tenant-context';
import {checkFoodResource,requireFoodManager} from './access';
import {ids,readJson,onlyKeys,sqlError,type Service,type SessionRequest} from './session-shared';
type ShiftRequest=SessionRequest&{params:SessionRequest['params']&{shiftId:string}};
const cents=(v:unknown,allowZero=false):v is number=>typeof v==='number'&&Number.isSafeInteger(v)
  &&v<=(10_000_000_000)&&(allowZero?v>=0:v>=1);
function scope(req:SessionRequest){return ids(req.params);}
function detail(req:ShiftRequest){
  const keys=scope(req),shiftId=req.params.shiftId.toLowerCase();
  return keys&&uuid.test(shiftId)?{...keys,shiftId}:null;
}
function mapError(error:string|undefined){
  if(error==='forbidden')return {status:403,code:'FORBIDDEN'};
  if(error==='not_found')return {status:404,code:'NOT_FOUND'};
  if(error==='already_open')return {status:409,code:'SHIFT_ALREADY_OPEN'};
  if(error==='shift_closed')return {status:409,code:'SHIFT_CLOSED'};
  if(error==='insufficient')return {status:409,code:'INSUFFICIENT_CASH'};
  if(error==='idempotency_conflict')return {status:409,code:'IDEMPOTENCY_CONFLICT'};
  if(error==='close_conflict')return {status:409,code:'CLOSE_CONFLICT'};
  if(error==='invalid')return {status:400,code:'INVALID_CASH_OPERATION'};
  return null;
}
async function execute(req:SessionRequest,res:ServerResponse,service:Service,
 sql:string,values:unknown[],tenantId:string,companyId:string,branchId:string){
  const identity=await userFor(req,res,service);
  if(identity===accessHandled){req.resume();return;}
  if(!identity){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
  const result=await withContext(service.pool,identity,tenantId,async client=>{
    if(!await checkFoodResource(client,tenantId,companyId,branchId,'cash'))return null;
    await requireFoodManager(client,tenantId,companyId,branchId);
    return (await client.query<{result:Record<string,unknown>}>(sql,values)).rows[0]?.result??null;
  });
  if(!result)return respond(res,404,{code:'NOT_FOUND'});
  const mapped=mapError(typeof result.error==='string'?result.error:undefined);
  if(mapped)return respond(res,mapped.status,{code:mapped.code});
  return respond(res,200,result);
}
export async function listCashShifts(req:SessionRequest,res:ServerResponse,service:Service):Promise<void>{
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled)return;
    if(!identity)return respond(res,401,{code:'UNAUTHENTICATED'});
    const keys=scope(req);
    if(!keys)return respond(res,404,{code:'NOT_FOUND'});
    const data=await withContext(service.pool,identity,keys.tenantId,async client=>{
      if(!await checkFoodResource(client,keys.tenantId,keys.companyId,keys.branchId,'cash'))return null;
      await requireFoodManager(client,keys.tenantId,keys.companyId,keys.branchId);
      const rows=(await client.query<{result:Record<string,unknown>}>(
        'SELECT public.food_cash_shift_totals($1,$2,$3,id) AS result FROM public.food_cash_shift WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 ORDER BY opened_at DESC,id DESC LIMIT 20',
        [keys.tenantId,keys.companyId,keys.branchId])).rows;
      if(rows.some(row=>!row.result))throw new Error('INVALID_CASH_SHIFT_RESULT');
      return {shifts:rows.map(row=>row.result),canManage:true};
    });
    return data?respond(res,200,data):respond(res,404,{code:'NOT_FOUND'});
  }catch(error){const mapped=sqlError(error);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,error);}
}
export async function openCashShift(req:SessionRequest,res:ServerResponse,service:Service,origin:string):Promise<void>{
  if(req.headers.origin!==origin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  try{
    const keys=scope(req);
    if(!keys){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const key=req.headers['idempotency-key'];
    if(typeof key!=='string'||!uuid.test(key)){req.resume();return respond(res,400,{code:'INVALID_IDEMPOTENCY_KEY'});}
    const body=await readJson(req,res);
    if(!body)return;
    if(!onlyKeys(body,['openingCashCents'])||Object.keys(body).length!==1
      ||!cents(body.openingCashCents,true))return respond(res,400,{code:'INVALID_CASH_OPERATION'});
    await execute(req,res,service,'SELECT public.food_cash_shift_open($1,$2,$3,$4,$5) AS result',
      [keys.tenantId,keys.companyId,keys.branchId,body.openingCashCents,key.toLowerCase()],
      keys.tenantId,keys.companyId,keys.branchId);
  }catch(error){const mapped=sqlError(error);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,error);}
}
export async function moveCashShift(req:ShiftRequest,res:ServerResponse,service:Service,origin:string):Promise<void>{
  if(req.headers.origin!==origin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  try{
    const keys=detail(req);
    if(!keys){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const key=req.headers['idempotency-key'];
    if(typeof key!=='string'||!uuid.test(key)){req.resume();return respond(res,400,{code:'INVALID_IDEMPOTENCY_KEY'});}
    const body=await readJson(req,res);
    if(!body)return;
    if(!onlyKeys(body,['kind','amountCents','note'])||Object.keys(body).length!==3
      ||!['sangria','suprimento'].includes(String(body.kind))||!cents(body.amountCents)
      ||typeof body.note!=='string'||body.note.length>120
      ||/[\u0000-\u001f\u007f]/.test(body.note))return respond(res,400,{code:'INVALID_CASH_OPERATION'});
    await execute(req,res,service,'SELECT public.food_cash_shift_move($1,$2,$3,$4,$5,$6,$7,$8) AS result',
      [keys.tenantId,keys.companyId,keys.branchId,keys.shiftId,body.kind,body.amountCents,body.note,key.toLowerCase()],
      keys.tenantId,keys.companyId,keys.branchId);
  }catch(error){const mapped=sqlError(error);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,error);}
}
export async function closeCashShift(req:ShiftRequest,res:ServerResponse,service:Service,origin:string):Promise<void>{
  if(req.headers.origin!==origin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  try{
    const keys=detail(req);
    if(!keys){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const body=await readJson(req,res);
    if(!body)return;
    if(!onlyKeys(body,['countedCashCents'])||Object.keys(body).length!==1
      ||!cents(body.countedCashCents,true))return respond(res,400,{code:'INVALID_CASH_OPERATION'});
    await execute(req,res,service,'SELECT public.food_cash_shift_close($1,$2,$3,$4,$5) AS result',
      [keys.tenantId,keys.companyId,keys.branchId,keys.shiftId,body.countedCashCents],
      keys.tenantId,keys.companyId,keys.branchId);
  }catch(error){const mapped=sqlError(error);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,error);}
}
