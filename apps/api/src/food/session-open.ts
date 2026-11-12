import type { ServerResponse } from 'node:http';
import { accessHandled, fail, respond, userFor, uuid, withContext } from '../auth/tenant-context';
import { checkFoodResource } from './access';
import type { Service, TableRequest } from './session-shared';
import { notesPattern, ids, readJson, onlyKeys, mapWrite, sqlError } from './session-shared';

export async function openFoodSession(req: TableRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const scope = ids(req.params);
    const tableId = req.params.tableId.toLowerCase();
    if (!scope || !uuid.test(tableId)) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !uuid.test(key)) { req.resume(); return respond(res, 400, { code: 'INVALID_IDEMPOTENCY_KEY' }); }
    const body = await readJson(req, res);
    if (!body) return;
    if (!onlyKeys(body, ['partySize', 'notes'])) return respond(res, 400, { code: 'INVALID_SESSION' });
    const partySize = body.partySize ?? null;
    if (partySize !== null && (typeof partySize !== 'number' || !Number.isInteger(partySize) || partySize < 1 || partySize > 30)) return respond(res, 400, { code: 'INVALID_SESSION' });
    const notes = typeof body.notes === 'string' ? body.notes.trim() : body.notes === undefined ? '' : null;
    if (notes === null || notes.length > 300 || notesPattern.test(notes)) return respond(res, 400, { code: 'INVALID_SESSION' });
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      const written = await client.query('SELECT public.food_open_table_session($1,$2,$3,$4,$5,$6,$7) AS result', [scope.tenantId, scope.companyId, scope.branchId, tableId, partySize, notes, key.toLowerCase()]);
      return (written.rows[0]?.result as Record<string, unknown> | null | undefined) ?? null;
    });
    const mapped = mapWrite(result);
    if (mapped) return respond(res, mapped.status, mapped.body);
    if (!result) return respond(res, 404, { code: 'NOT_FOUND' });
    return respond(res, result.replayed === true ? 200 : 201, result.session ? { session: result.session, replayed: result.replayed === true } : result);
  } catch (error) {
    const mapped = sqlError(error);
    if (mapped) return respond(res, mapped.status, { code: mapped.code });
    return fail(res, error);
  }
}
