import type { ServerResponse } from 'node:http';
import { accessHandled, fail, respond, userFor, uuid, withContext } from '../auth/tenant-context';
import { checkFoodResource, requireFoodManager } from './access';
import type { Service, TableRequest } from './session-shared';
import { ids, readJson, onlyKeys, mapWrite, sqlError } from './session-shared';

export async function requestSessionBill(req: TableRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const scope = ids(req.params);
    const tableId = req.params.tableId.toLowerCase();
    if (!scope || !uuid.test(tableId)) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const body = await readJson(req, res);
    if (!body) return;
    if (!onlyKeys(body, [])) return respond(res, 400, { code: 'INVALID_INPUT' });
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      const sessionRow = (await client.query('SELECT id FROM public.food_table_session WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND table_id=$4 AND state <> \'closed\'', [scope.tenantId, scope.companyId, scope.branchId, tableId])).rows[0];
      if (!sessionRow) return { error: 'not_found' };
      const written = await client.query('SELECT public.food_request_bill($1,$2,$3,$4,$5) AS result', [scope.tenantId, scope.companyId, scope.branchId, tableId, sessionRow.id]);
      return (written.rows[0]?.result as Record<string, unknown> | null | undefined) ?? null;
    });
    const mapped = mapWrite(result);
    if (mapped) return respond(res, mapped.status, mapped.body);
    if (!result) return respond(res, 404, { code: 'NOT_FOUND' });
    return respond(res, 200, { state: 'awaiting_bill', itemCents: Number(result.itemCents), feeCents: Number(result.feeCents), totalCents: Number(result.totalCents), serviceFeePercent: Number(result.serviceFeePercent), feeWaived: result.feeWaived === true, itemCount: Number(result.itemCount) });
  } catch (error) {
    const mapped = sqlError(error);
    if (mapped) return respond(res, mapped.status, { code: mapped.code });
    return fail(res, error);
  }
}

export async function setSessionFeeWaiver(req: TableRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const scope = ids(req.params);
    const tableId = req.params.tableId.toLowerCase();
    if (!scope || !uuid.test(tableId)) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const body = await readJson(req, res);
    if (!body) return;
    if (!onlyKeys(body, ['waived']) || typeof body.waived !== 'boolean') return respond(res, 400, { code: 'INVALID_INPUT' });
    const waived = body.waived;
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
      const sessionRow = (await client.query('SELECT id FROM public.food_table_session WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND table_id=$4 AND state <> \'closed\'', [scope.tenantId, scope.companyId, scope.branchId, tableId])).rows[0];
      if (!sessionRow) return { error: 'not_found' };
      const written = await client.query('SELECT public.food_set_session_fee_waiver($1,$2,$3,$4,$5,$6) AS result', [scope.tenantId, scope.companyId, scope.branchId, tableId, sessionRow.id, waived]);
      return (written.rows[0]?.result as Record<string, unknown> | null | undefined) ?? null;
    });
    const mapped = mapWrite(result);
    if (mapped) return respond(res, mapped.status, mapped.body);
    if (!result) return respond(res, 404, { code: 'NOT_FOUND' });
    return respond(res, 200, { feeWaived: result.feeWaived === true, changed: result.changed === true });
  } catch (error) {
    const mapped = sqlError(error);
    if (mapped) return respond(res, mapped.status, { code: mapped.code });
    return fail(res, error);
  }
}

export async function closeFoodSession(req: TableRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const scope = ids(req.params);
    const tableId = req.params.tableId.toLowerCase();
    if (!scope || !uuid.test(tableId)) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const body = await readJson(req, res);
    if (!body) return;
    if (!onlyKeys(body, ['method', 'sessionId'])) return respond(res, 400, { code: 'INVALID_INPUT' });
    const method = typeof body.method === 'string' ? body.method : '';
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.toLowerCase() : '';
    if (!uuid.test(sessionId)) return respond(res, 400, { code: 'INVALID_SESSION_ID' });
    if (!['cash', 'pix', 'card_credit', 'card_debit', 'meal_voucher'].includes(method)) return respond(res, 400, { code: 'INVALID_METHOD' });
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
      // Usar sempre a sessão original: o SQL bloqueia a linha, valida a mesa e
      // recupera um pagamento concluído mesmo depois de a mesa ser liberada.
      const written = await client.query('SELECT public.food_close_session($1,$2,$3,$4,$5,$6) AS result', [scope.tenantId, scope.companyId, scope.branchId, tableId, sessionId, method]);
      return (written.rows[0]?.result as Record<string, unknown> | null | undefined) ?? null;
    });
    const mapped = mapWrite(result);
    if (mapped) return respond(res, mapped.status, mapped.body);
    if (result?.error === 'empty_session') return respond(res, 409, { code: 'EMPTY_SESSION' });
    if (!result || result.state !== 'closed') return respond(res, 503, { code: 'INVALID_CLOSE_RESPONSE' });
    return respond(res, 200, { state: 'closed', amountCents: Number(result.amountCents), feeCents: Number(result.feeCents), method: result.method, replayed: result.replayed === true });
  } catch (error) {
    const mapped = sqlError(error);
    if (mapped) return respond(res, mapped.status, { code: mapped.code });
    return fail(res, error);
  }
}

export async function closeFoodSessionSplit(req: TableRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const scope = ids(req.params);
    const tableId = req.params.tableId.toLowerCase();
    if (!scope || !uuid.test(tableId)) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const body = await readJson(req, res);
    if (!body) return;
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.toLowerCase() : '';
    if (!onlyKeys(body, ['sessionId', 'parts']) || Object.keys(body).length !== 2
      || !uuid.test(sessionId) || !Array.isArray(body.parts)
      || body.parts.length < 2 || body.parts.length > 30) return respond(res, 400, { code: 'INVALID_SPLIT' });
    const methods = new Set(['cash','pix','card_credit','card_debit','meal_voucher']);
    let total = 0;
    for (const entry of body.parts) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return respond(res, 400, { code: 'INVALID_SPLIT' });
      const part = entry as Record<string, unknown>;
      if (!onlyKeys(part,['method','amountCents']) || Object.keys(part).length !== 2
        || typeof part.method !== 'string' || !methods.has(part.method)
        || typeof part.amountCents !== 'number' || !Number.isSafeInteger(part.amountCents)
        || part.amountCents <= 0 || part.amountCents > 10_000_000_000) return respond(res, 400, { code: 'INVALID_SPLIT' });
      total += part.amountCents;
      if (!Number.isSafeInteger(total) || total > 10_000_000_000) return respond(res, 400, { code: 'INVALID_SPLIT' });
    }
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      await requireFoodManager(client, scope.tenantId, scope.companyId, scope.branchId);
      const written = await client.query('SELECT public.food_close_session_split($1,$2,$3,$4,$5,$6::jsonb) AS result',
        [scope.tenantId, scope.companyId, scope.branchId, tableId, sessionId, JSON.stringify(body.parts)]);
      return (written.rows[0]?.result as Record<string, unknown> | null | undefined) ?? null;
    });
    const mapped = mapWrite(result);
    if (mapped) return respond(res, mapped.status, mapped.body);
    if (result?.error === 'invalid_split') return respond(res, 400, { code: 'INVALID_SPLIT' });
    if (result?.error === 'split_conflict') return respond(res, 409, { code: 'SPLIT_CONFLICT' });
    if (result?.error === 'amount_changed') return respond(res, 409, { code: 'AMOUNT_CHANGED', totalCents: Number(result.totalCents) });
    if (result?.error === 'empty_session') return respond(res, 409, { code: 'EMPTY_SESSION' });
    if (!result || result.state !== 'closed' || result.method !== 'mixed') return respond(res, 503, { code: 'INVALID_CLOSE_RESPONSE' });
    return respond(res, 200, { state: 'closed', method: 'mixed', amountCents: Number(result.amountCents),
      feeCents: Number(result.feeCents), replayed: result.replayed === true });
  } catch (error) {
    const mapped = sqlError(error);
    if (mapped) return respond(res, mapped.status, { code: mapped.code });
    return fail(res, error);
  }
}

export async function closeFoodSessionByItems(req: TableRequest,res:ServerResponse,service:Service,trustedOrigin:string):Promise<void>{
  if(req.headers.origin!==trustedOrigin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled){req.resume();return;}
    if(!identity){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
    const scope=ids(req.params),tableId=req.params.tableId.toLowerCase();
    if(!scope||!uuid.test(tableId)){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const body=await readJson(req,res);
    if(!body)return;
    const sessionId=typeof body.sessionId==='string'?body.sessionId.toLowerCase():'';
    if(!onlyKeys(body,['sessionId','parts','allocations'])||Object.keys(body).length!==3
      ||!uuid.test(sessionId)||!Array.isArray(body.parts)||body.parts.length<2||body.parts.length>30
      ||!Array.isArray(body.allocations)||body.allocations.length<2||body.allocations.length>200)
      return respond(res,400,{code:'INVALID_SPLIT'});
    const methods=new Set(['cash','pix','card_credit','card_debit','meal_voucher']);
    let sum=0;
    for(const value of body.parts){
      if(!value||typeof value!=='object'||Array.isArray(value))
        return respond(res,400,{code:'INVALID_SPLIT'});
      const part=value as Record<string,unknown>;
      if(!onlyKeys(part,['method','amountCents'])||Object.keys(part).length!==2
        ||typeof part.method!=='string'||!methods.has(part.method)
        ||typeof part.amountCents!=='number'||!Number.isSafeInteger(part.amountCents)
        ||part.amountCents<1||part.amountCents>10_000_000_000)
        return respond(res,400,{code:'INVALID_SPLIT'});
      sum+=part.amountCents;
      if(!Number.isSafeInteger(sum)||sum>10_000_000_000)return respond(res,400,{code:'INVALID_SPLIT'});
    }
    const assignments:{itemId:string;payer:number;quantity:number}[]=[];
    const seen=new Set<string>();
    for(const value of body.allocations){
      if(!value||typeof value!=='object'||Array.isArray(value))
        return respond(res,400,{code:'INVALID_SPLIT'});
      const allocation=value as Record<string,unknown>;
      if(!onlyKeys(allocation,['itemId','payer','quantity'])||Object.keys(allocation).length!==3
        ||typeof allocation.itemId!=='string'||!uuid.test(allocation.itemId)
        ||typeof allocation.payer!=='number'||!Number.isInteger(allocation.payer)
        ||allocation.payer<1||allocation.payer>body.parts.length
        ||typeof allocation.quantity!=='number'||!Number.isInteger(allocation.quantity)
        ||allocation.quantity<1||allocation.quantity>99)
        return respond(res,400,{code:'INVALID_SPLIT'});
      const itemId=allocation.itemId.toLowerCase();
      const key=itemId+':'+allocation.payer;
      if(seen.has(key))return respond(res,400,{code:'INVALID_SPLIT'});
      seen.add(key);
      assignments.push({itemId,payer:allocation.payer,quantity:allocation.quantity});
    }
    const result=await withContext(service.pool,identity,scope.tenantId,async client=>{
      if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'session'))return null;
      await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
      return (await client.query<{result:Record<string,unknown>}>(
        'SELECT public.food_close_session_by_items($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb) AS result',
        [scope.tenantId,scope.companyId,scope.branchId,tableId,sessionId,
          JSON.stringify(body.parts),JSON.stringify(assignments)])).rows[0]?.result??null;
    });
    const mapped=mapWrite(result);
    if(mapped)return respond(res,mapped.status,mapped.body);
    if(result?.error==='invalid')return respond(res,400,{code:'INVALID_SPLIT'});
    if(result?.error==='bill_not_requested')return respond(res,409,{code:'BILL_REQUIRED'});
    if(result?.error==='amount_changed')return respond(res,409,{code:'AMOUNT_CHANGED',totalCents:result.totalCents??null});
    if(result?.error==='split_conflict')return respond(res,409,{code:'SPLIT_CONFLICT'});
    if(result?.error==='empty_session')return respond(res,409,{code:'EMPTY_SESSION'});
    if(!result||result.state!=='closed'||result.method!=='mixed')
      return respond(res,503,{code:'INVALID_CLOSE_RESPONSE'});
    return respond(res,200,{state:'closed',method:'mixed',amountCents:Number(result.amountCents),
      feeCents:Number(result.feeCents),replayed:result.replayed===true});
  }catch(error){const mapped=sqlError(error);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,error);}
}

export async function transferFoodSession(req: TableRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const scope = ids(req.params);
    const tableId = req.params.tableId.toLowerCase();
    if (!scope || !uuid.test(tableId)) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const body = await readJson(req, res);
    if (!body) return;
    if (!onlyKeys(body, ['targetTableId'])) return respond(res, 400, { code: 'INVALID_INPUT' });
    const targetId = typeof body.targetTableId === 'string' ? body.targetTableId.toLowerCase() : '';
    if (!uuid.test(targetId) || targetId === tableId) return respond(res, 400, { code: 'INVALID_TARGET' });
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      const session = (await client.query('SELECT id FROM public.food_table_session WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND table_id=$4 AND state <> \'closed\'', [scope.tenantId, scope.companyId, scope.branchId, tableId])).rows[0];
      if (!session) return { error: 'not_found' };
      const written = await client.query('SELECT public.food_transfer_session($1,$2,$3,$4,$5,$6) AS result', [scope.tenantId, scope.companyId, scope.branchId, tableId, session.id, targetId]);
      return (written.rows[0]?.result as Record<string, unknown> | null | undefined) ?? null;
    });
    const mapped = mapWrite(result);
    if (mapped) return respond(res, mapped.status, mapped.body);
    if (!result) return respond(res, 404, { code: 'NOT_FOUND' });
    if (result.error === 'target_unavailable') return respond(res, 409, { code: 'TARGET_UNAVAILABLE', status: result.status });
    if (result.error === 'target_not_found') return respond(res, 404, { code: 'TARGET_NOT_FOUND' });
    return respond(res, 200, { state: 'transferred', tableId: targetId });
  } catch (error) {
    const mapped = sqlError(error);
    if (mapped) return respond(res, mapped.status, { code: mapped.code });
    return fail(res, error);
  }
}
