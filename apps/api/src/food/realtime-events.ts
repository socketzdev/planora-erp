import type {ServerResponse} from 'node:http';
import {accessHandled,respond,userFor,withContext,TenantAccessError} from '../auth/tenant-context';
import {checkFoodResource} from './access';
import {ids,type Service,type SessionRequest} from './session-shared';

let streams=0;
const MAX_STREAMS=48;
const MAX_CURSOR=9223372036854775807n;
const PULSE_MS=2400;
const HEARTBEAT_MS=12000;
const waiterKinds=new Set(['table','session','print','product','staff']);
export function parseFoodEventCursor(value:unknown):bigint|null{
  if(value==null||value==='')return null;
  if(typeof value!=='string'||!/^(?:0|[1-9][0-9]{0,18})$/.test(value))return -1n;
  const n=BigInt(value);
  return n<=MAX_CURSOR?n:-1n;
}
export async function foodEventsSse(req:SessionRequest,res:ServerResponse,service:Service):Promise<void>{
  const scope=ids(req.params);
  if(!scope)return respond(res,404,{code:'NOT_FOUND'});
  if(req.headers.origin&&req.headers.origin!==process.env.WEB_ORIGIN)
    return respond(res,403,{code:'FORBIDDEN_ORIGIN'});
  const suppliedCursor=parseFoodEventCursor(req.headers['last-event-id']);
  if(suppliedCursor===-1n)return respond(res,400,{code:'INVALID_EVENT_CURSOR'});
  const query=new URL(req.url??'/','http://localhost').searchParams;
  if([...query.keys()].length!==0)return respond(res,400,{code:'INVALID_QUERY'});
  if(streams>=MAX_STREAMS)return respond(res,429,{code:'SSE_CAPACITY',retryAfterSeconds:15});
  let identity:Awaited<ReturnType<typeof userFor>>;
  try{identity=await userFor(req,res,service);}
  catch{return respond(res,503,{code:'UNAVAILABLE'});}
  if(identity===accessHandled)return;
  if(!identity)return respond(res,401,{code:'UNAUTHENTICATED'});
  const params=[scope.tenantId,scope.companyId,scope.branchId];
  let cursor:bigint;
  const currentUserId=identity.userId;
  const roleSql='SELECT EXISTS(SELECT 1 FROM public.food_staff_assignment WHERE tenant_id=$1 AND company_id=$2 AND user_id=$4 AND role=$5) AS waiter';
  const lockSql='SELECT public.food_session_lock($1,$2,$3) AS allowed';
  try{
    const checked=await withContext(service.pool,identity,scope.tenantId,async client=>{
      if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'events'))return null;
      const lock=await client.query<{allowed:boolean}>(lockSql,params);
      if(lock.rows[0]?.allowed!==true)throw new TenantAccessError(403,'FORBIDDEN');
      const max=await client.query<{seq:string}>(
        'SELECT COALESCE(MAX(seq),0)::text AS seq FROM public.food_branch_event WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3',params);
      return BigInt(max.rows[0]?.seq??'0');
    });
    if(checked===null)return respond(res,404,{code:'NOT_FOUND'});
    cursor=suppliedCursor===null?checked:suppliedCursor<=checked?suppliedCursor:checked;
  }catch(error){
    if(error instanceof TenantAccessError)return respond(res,error.status,{code:error.code});
    return respond(res,503,{code:'SSE_UNAVAILABLE'});
  }
  streams++;
  let closed=false,busy=false,heartbeat=Date.now();
  const timerRef:{current:ReturnType<typeof setInterval>|undefined}={current:undefined};
  const close=()=>{
    if(closed)return;closed=true;streams=Math.max(0,streams-1);
    if(timerRef.current)clearInterval(timerRef.current);
    if(!res.writableEnded)res.end();
  };
  const write=(chunk:string)=>{
    if(closed||res.writableEnded||res.destroyed)return false;
    if(!res.write(chunk)){close();return false;}
    return true;
  };
  req.once('aborted',close);
  res.once('close',close);
  res.writeHead(200,{
    'content-type':'text/event-stream; charset=utf-8',
    'cache-control':'no-store, no-transform',
    'x-accel-buffering':'no',
    'x-content-type-options':'nosniff',
    'connection':'keep-alive'
  });
  if(!write('retry: 5000\nevent: ready\ndata: {}\n\n'))return;
  const poll=async()=>{
    if(busy||closed)return;busy=true;
    try{
      const snapshot=await withContext(service.pool,identity,scope.tenantId,async client=>{
        if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'events'))
          throw new TenantAccessError(404,'NOT_FOUND');
        const lock=await client.query<{allowed:boolean}>(lockSql,params);
        if(lock.rows[0]?.allowed!==true)throw new TenantAccessError(403,'FORBIDDEN');
        const role=await client.query<{waiter:boolean}>(roleSql,[...params,currentUserId,'waiter']);
        const freshWaiter=role.rows[0]?.waiter===true;
        const rows=await client.query<{seq:string;kind:string}>(
          'SELECT seq::text,kind FROM public.food_branch_event WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND seq>$4::bigint ORDER BY seq LIMIT 150',
          [...params,cursor.toString()]);
        return {rows:rows.rows,waiter:freshWaiter};
      });
      if(closed)return;
      if(snapshot.rows.length){
        cursor=BigInt(snapshot.rows.at(-1)!.seq);
        const visible=snapshot.rows.some(row=>!snapshot.waiter||waiterKinds.has(row.kind));
        if(visible&&!write('id: '+cursor.toString()+'\nevent: invalidate\ndata: {"category":"changed"}\n\n'))return;
      }
      if(Date.now()-heartbeat>=HEARTBEAT_MS){
        heartbeat=Date.now();
        write(': heartbeat\n\n');
      }
    }catch{
      // Revogação ou erro de banco: fail-closed. Reconexão reautentica a sessão.
      write('event: revoked\ndata: {}\n\n');close();
    }finally{busy=false;}
  };
  timerRef.current=setInterval(()=>void poll(),PULSE_MS);
  void poll();
}
