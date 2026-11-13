import type {ServerResponse} from 'node:http';
import {accessHandled,fail,respond,userFor,uuid,withContext} from '../auth/tenant-context';
import {checkFoodResource,requireFoodManager} from './access';
import {ids,readJson,onlyKeys,sqlError,type SessionRequest,type Service} from './session-shared';

type ReservationRequest=SessionRequest & {params:SessionRequest['params']&{reservationId:string}};
const timeValid=(value:unknown):value is string=>typeof value==='string'
 && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)
 && Number.isFinite(Date.parse(value));
const dayValid=(value:unknown):value is string=>typeof value==='string'
 && /^\d{4}-\d{2}-\d{2}$/.test(value)
 && !Number.isNaN(Date.parse(value+'T12:00:00Z'))
 && new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value;
function details(req:ReservationRequest){
  const scope=ids(req.params),reservationId=req.params.reservationId.toLowerCase();
  return scope&&uuid.test(reservationId)?{...scope,reservationId}:null;
}
function errorResult(value:Record<string,unknown>|null){
  if(!value)return {status:404,code:'NOT_FOUND'};
  switch(value.error){
    case 'forbidden':return {status:403,code:'FORBIDDEN'};
    case 'not_found':case 'table_not_found':return {status:404,code:'NOT_FOUND'};
    case 'capacity_exceeded':return {status:409,code:'CAPACITY_EXCEEDED'};
    case 'time_conflict':return {status:409,code:'RESERVATION_CONFLICT'};
    case 'revision_conflict':return {status:409,code:'REVISION_CONFLICT'};
    case 'status_conflict':return {status:409,code:'STATUS_CONFLICT'};
    case 'idempotency_conflict':return {status:409,code:'IDEMPOTENCY_CONFLICT'};
    case 'invalid_time':return {status:400,code:'INVALID_TIME'};
    case 'invalid':return {status:400,code:'INVALID_RESERVATION'};
    default:return null;
  }
}
async function mutate(req:ReservationRequest,res:ServerResponse,service:Service,
  tenantId:string,companyId:string,branchId:string,sql:string,params:unknown[]):Promise<void>{
  const identity=await userFor(req,res,service);
  if(identity===accessHandled){req.resume();return;}
  if(!identity){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
  const value=await withContext(service.pool,identity,tenantId,async client=>{
    if(!await checkFoodResource(client,tenantId,companyId,branchId,'reservation'))return null;
    await requireFoodManager(client,tenantId,companyId,branchId);
    return (await client.query<{result:Record<string,unknown>}>(sql,params)).rows[0]?.result??null;
  });
  const mapped=errorResult(value);
  if(mapped)return respond(res,mapped.status,{code:mapped.code});
  if(!value||typeof value.replayed!=='boolean'||!Number.isInteger(value.revision)
    ||!['booked','cancelled','completed'].includes(String(value.status)))
    return respond(res,503,{code:'INVALID_RESERVATION_RESPONSE'});
  return respond(res,200,value);
}
export async function listReservations(req:SessionRequest,res:ServerResponse,service:Service):Promise<void>{
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled)return;
    if(!identity)return respond(res,401,{code:'UNAUTHENTICATED'});
    const scope=ids(req.params);if(!scope)return respond(res,404,{code:'NOT_FOUND'});
    const search=new URL(req.url??'/','http://localhost').searchParams;
    const from=search.get('from')??new Date().toISOString().slice(0,10);
    const daysText=search.get('days')??'14';
    if(!dayValid(from)||!/^(?:[1-9]|[12][0-9]|3[01])$/.test(daysText))
      return respond(res,400,{code:'INVALID_QUERY'});
    const days=Number(daysText);
    const data=await withContext(service.pool,identity,scope.tenantId,async client=>{
      if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'reservation'))return null;
      await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
      const zone=(await client.query<{timezone:string}>(
        'SELECT public.food_company_timezone($1,$2) AS timezone',
        [scope.tenantId,scope.companyId])).rows[0]?.timezone??'America/Sao_Paulo';
      const rows=(await client.query("SELECT r.id,r.table_id AS \"tableId\",t.name AS \"tableName\",\n r.customer_name AS \"customerName\",r.phone,r.party_size AS \"partySize\",\n r.starts_at AS \"startsAt\",r.ends_at AS \"endsAt\",\n r.notes,r.status,r.revision,r.created_at AS \"createdAt\"\n FROM public.food_reservation r JOIN public.food_table t\n ON t.tenant_id=r.tenant_id AND t.company_id=r.company_id\n  AND t.branch_id=r.branch_id AND t.id=r.table_id\n WHERE r.tenant_id=$1 AND r.company_id=$2 AND r.branch_id=$3\n AND r.starts_at >= ($4::date::timestamp AT TIME ZONE $5)\n AND r.starts_at < (($4::date+$6::int)::timestamp AT TIME ZONE $5)\n ORDER BY r.starts_at,r.id LIMIT 201",
        [scope.tenantId,scope.companyId,scope.branchId,from,zone,days])).rows;
      return {reservations:rows.slice(0,200),hasMore:rows.length>200,canManage:true,from,days,timezone:zone};
    });
    return data?respond(res,200,data):respond(res,404,{code:'NOT_FOUND'});
  }catch(error){const mapped=sqlError(error);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,error);}
}
export async function createReservation(req:ReservationRequest,res:ServerResponse,service:Service,origin:string):Promise<void>{
  if(req.headers.origin!==origin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  try{
    const scope=ids(req.params);if(!scope){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const key=req.headers['idempotency-key'];
    if(typeof key!=='string'||!uuid.test(key)){req.resume();return respond(res,400,{code:'INVALID_IDEMPOTENCY_KEY'});}
    const body=await readJson(req,res);if(!body)return;
    if(!onlyKeys(body,['tableId','customerName','phone','partySize','startsAt','endsAt','notes'])
      ||Object.keys(body).length!==7||typeof body.tableId!=='string'||!uuid.test(body.tableId)
      ||typeof body.customerName!=='string'||typeof body.phone!=='string'
      ||typeof body.notes!=='string'||!Number.isInteger(body.partySize)
      ||(body.partySize as number)<1||(body.partySize as number)>30
      ||!timeValid(body.startsAt)||!timeValid(body.endsAt))
      return respond(res,400,{code:'INVALID_RESERVATION'});
    const name=body.customerName.trim(),phone=body.phone.replace(/\D/g,''),notes=body.notes.trim();
    if(name.length<1||name.length>100||(phone.length>0&&!/^\d{8,13}$/.test(phone))
      ||notes.length>240||/[\u0000-\u001f\u007f]/.test(name+notes))
      return respond(res,400,{code:'INVALID_RESERVATION'});
    await mutate(req,res,service,scope.tenantId,scope.companyId,scope.branchId,
      'SELECT public.food_reservation_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS result',
      [scope.tenantId,scope.companyId,scope.branchId,body.tableId.toLowerCase(),
        name,phone,body.partySize,body.startsAt,body.endsAt,notes,key.toLowerCase()]);
  }catch(error){const mapped=sqlError(error);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,error);}
}
export async function rescheduleReservation(req:ReservationRequest,res:ServerResponse,service:Service,origin:string):Promise<void>{
  if(req.headers.origin!==origin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  try{
    const scope=details(req);if(!scope){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const body=await readJson(req,res);if(!body)return;
    if(!onlyKeys(body,['tableId','startsAt','endsAt','expectedRevision'])
      ||Object.keys(body).length!==4||typeof body.tableId!=='string'||!uuid.test(body.tableId)
      ||!timeValid(body.startsAt)||!timeValid(body.endsAt)
      ||typeof body.expectedRevision!=='number'||!Number.isInteger(body.expectedRevision)
      ||body.expectedRevision<1)
      return respond(res,400,{code:'INVALID_RESERVATION'});
    await mutate(req,res,service,scope.tenantId,scope.companyId,scope.branchId,
      'SELECT public.food_reservation_reschedule($1,$2,$3,$4,$5,$6,$7,$8) AS result',
      [scope.tenantId,scope.companyId,scope.branchId,scope.reservationId,
        body.tableId.toLowerCase(),body.startsAt,body.endsAt,body.expectedRevision]);
  }catch(error){const mapped=sqlError(error);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,error);}
}
export async function transitionReservation(req:ReservationRequest,res:ServerResponse,service:Service,origin:string):Promise<void>{
  if(req.headers.origin!==origin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  try{
    const scope=details(req);if(!scope){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const body=await readJson(req,res);if(!body)return;
    if(!onlyKeys(body,['status','expectedRevision'])||Object.keys(body).length!==2
      ||!['cancelled','completed'].includes(String(body.status))
      ||typeof body.expectedRevision!=='number'||!Number.isInteger(body.expectedRevision)
      ||body.expectedRevision<1)
      return respond(res,400,{code:'INVALID_RESERVATION'});
    await mutate(req,res,service,scope.tenantId,scope.companyId,scope.branchId,
      'SELECT public.food_reservation_transition($1,$2,$3,$4,$5,$6) AS result',
      [scope.tenantId,scope.companyId,scope.branchId,scope.reservationId,
        body.status,body.expectedRevision]);
  }catch(error){const mapped=sqlError(error);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,error);}
}
