import type { ServerResponse } from 'node:http';
import type { PoolClient } from 'pg';
import { accessHandled, fail, respond, TenantAccessError, userFor, uuid, withContext } from '../auth/tenant-context';
import { checkFoodResource } from './access';
import type { Service, SessionRequest } from './session-shared';
import { ids, mapWrite, onlyKeys, readJson, sqlError } from './session-shared';

type PrintJobRequest = SessionRequest & { params: SessionRequest['params'] & { jobId: string } };

// Acesso à filial não basta: apenas quem pode operar comandas no SQL
// (gerente autorizado ou garçom escalado nesta unidade) vê as vias.
async function requirePrintOperator(client:PoolClient,tenantId:string,companyId:string,branchId:string):Promise<void> {
  const permission=await client.query<{allowed:boolean}>(
    'SELECT public.food_session_lock($1,$2,$3) AS allowed',
    [tenantId,companyId,branchId]);
  if(permission.rows[0]?.allowed!==true)throw new TenantAccessError(403,'FORBIDDEN');
}

// Fila operacional da unidade; apenas trabalhos ainda não conferidos.
// A via é imutável e pode ser recuperada de outro terminal após falha de rede.
export async function listFoodPrintJobs(req: SessionRequest, res: ServerResponse, service: Service): Promise<void> {
  try {
    const identity = await userFor(req,res,service);
    if (identity === accessHandled) return;
    if (!identity) return respond(res,401,{code:'UNAUTHENTICATED'});
    const scope = ids(req.params);
    if (!scope) return respond(res,404,{code:'NOT_FOUND'});
    const data = await withContext(service.pool,identity,scope.tenantId,async client=>{
      if (!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'print')) return null;
      await requirePrintOperator(client,scope.tenantId,scope.companyId,scope.branchId);
      const params=[scope.tenantId,scope.companyId,scope.branchId];
      const count=await client.query<{ count:number }>(
        'SELECT count(*)::integer AS count FROM public.food_print_job WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND confirmed_at IS NULL',params);
      const jobs=await client.query(
        `SELECT id,session_id AS "sessionId",table_id AS "tableId",payload,
            created_at AS "createdAt",created_by AS "createdBy"
          FROM public.food_print_job
          WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND confirmed_at IS NULL
          ORDER BY created_at,id LIMIT 100`,params);
      return {jobs:jobs.rows,pendingCount:count.rows[0]?.count??0};
    });
    return data ? respond(res,200,data) : respond(res,404,{code:'NOT_FOUND'});
  } catch(error) {
    const mapped=sqlError(error);
    if(mapped)return respond(res,mapped.status,{code:mapped.code});
    return fail(res,error);
  }
}

export async function confirmFoodPrintJob(req: PrintJobRequest,res:ServerResponse,service:Service,trustedOrigin:string): Promise<void> {
  if(req.headers.origin!==trustedOrigin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled){req.resume();return;}
    if(!identity){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
    const scope=ids(req.params);
    const jobId=req.params.jobId.toLowerCase();
    if(!scope||!uuid.test(jobId)){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const body=await readJson(req,res);
    if(!body)return;
    if(!onlyKeys(body,[]))return respond(res,400,{code:'INVALID_INPUT'});
    const data=await withContext(service.pool,identity,scope.tenantId,async client=>{
      if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'print'))return null;
      await requirePrintOperator(client,scope.tenantId,scope.companyId,scope.branchId);
      const result=await client.query('SELECT public.food_confirm_print_job($1,$2,$3,$4) AS result',
        [scope.tenantId,scope.companyId,scope.branchId,jobId]);
      return (result.rows[0]?.result as Record<string,unknown>|null|undefined)??null;
    });
    const mapped=mapWrite(data);
    if(mapped)return respond(res,mapped.status,mapped.body);
    if(!data)return respond(res,404,{code:'NOT_FOUND'});
    if(data.state!=='confirmed'||typeof data.replayed!=='boolean')
      throw new Error('Resposta de confirmação de impressão inválida');
    return respond(res,200,{state:'confirmed',replayed:data.replayed});
  }catch(error){
    const mapped=sqlError(error);
    if(mapped)return respond(res,mapped.status,{code:mapped.code});
    return fail(res,error);
  }
}
