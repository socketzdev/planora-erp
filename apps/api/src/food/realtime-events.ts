import type {ServerResponse} from 'node:http';
import {accessHandled,respond,userFor,withContext,TenantAccessError} from '../auth/tenant-context';
import {checkFoodResource,isFoodWaiter} from './access';
import {ids,type Service,type SessionRequest} from './session-shared';

let streams=0;
const MAX_STREAMS=48;
const MAX_USER_STREAMS=6;
const MAX_BRANCH_STREAMS=32;
const perUser=new Map<string,number>(),perBranch=new Map<string,number>();
function reserveStream(user:string,branch:string):(()=>void)|null{
 const users=perUser.get(user)??0,branches=perBranch.get(branch)??0;
 if(streams>=MAX_STREAMS||users>=MAX_USER_STREAMS||branches>=MAX_BRANCH_STREAMS)return null;
 streams++;perUser.set(user,users+1);perBranch.set(branch,branches+1);
 let active=true;
 return ()=>{
  if(!active)return;active=false;streams=Math.max(0,streams-1);
  for(const [map,key] of [[perUser,user],[perBranch,branch]] as const){
   const next=(map.get(key)??1)-1;
   if(next<=0)map.delete(key);else map.set(key,next);
  }
 };
}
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
  let identity:Awaited<ReturnType<typeof userFor>>;
  try{identity=await userFor(req,res,service);}
  catch{return respond(res,503,{code:'UNAVAILABLE'});}
  if(identity===accessHandled)return;
  if(!identity)return respond(res,401,{code:'UNAUTHENTICATED'});
  // Reserve capacity atomically before the awaited SQL authorization checks.
  const release=reserveStream(identity.userId,[scope.tenantId,scope.companyId,scope.branchId].join(':'));
  if(!release)return respond(res,429,{code:'SSE_CAPACITY',retryAfterSeconds:15});
  const params=[scope.tenantId,scope.companyId,scope.branchId];
  let cursor:bigint;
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
    if(checked===null){release();return respond(res,404,{code:'NOT_FOUND'});}
    cursor=suppliedCursor===null?checked:suppliedCursor<=checked?suppliedCursor:checked;
  }catch(error){
    release();
    if(error instanceof TenantAccessError)return respond(res,error.status,{code:error.code});
    return respond(res,503,{code:'SSE_UNAVAILABLE'});
  }
  let closed=false,busy=false,heartbeat=Date.now();
  const timerRef:{current:ReturnType<typeof setInterval>|undefined}={current:undefined};
  const close=()=>{
    if(closed)return;closed=true;release();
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
        const freshWaiter=await isFoodWaiter(client,scope.tenantId,scope.companyId);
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
    }catch(error){
      // Falta de autorização encerra o canal; falha temporária convida à reconexão.
      write(error instanceof TenantAccessError ? 'event: revoked\ndata: {}\n\n' : 'event: interrupted\ndata: {}\n\n');close();
    }finally{busy=false;}
  };
  timerRef.current=setInterval(()=>void poll(),PULSE_MS);
  void poll();
}
