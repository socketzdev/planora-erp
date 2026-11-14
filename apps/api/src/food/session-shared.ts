import type { IncomingMessage, ServerResponse } from 'node:http';
import type { createAuth } from '../auth/auth';
import { prepareAuthBody } from '../auth/request-security';
import { respond, TenantAccessError, uuid } from '../auth/tenant-context';

export type Service = NonNullable<ReturnType<typeof createAuth>>;
export type SessionRequest = IncomingMessage & { params: { tenantId: string; companyId: string; branchId: string } };
export type TableRequest = SessionRequest & { params: SessionRequest['params'] & { tableId: string } };
export type ItemRequest = TableRequest & { params: TableRequest['params'] & { itemId: string } };
export const notesPattern = /[\u0000-\u001f\u007f]/;

export function ids(params: SessionRequest['params']) {
  const tenantId = params.tenantId.toLowerCase(), companyId = params.companyId.toLowerCase(), branchId = params.branchId.toLowerCase();
  return uuid.test(tenantId) && uuid.test(companyId) && uuid.test(branchId) ? { tenantId, companyId, branchId } : null;
}

export async function readJson(req: IncomingMessage, res: ServerResponse): Promise<Record<string, unknown> | null> {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) { respond(res, 415, { code: 'INVALID_CONTENT_TYPE' }); return null; }
  if (!await prepareAuthBody(req, res)) return null;
  try {
    const value = JSON.parse((req as IncomingMessage & { body: string }).body) as unknown;
    if (!value || typeof value !== 'object' || Array.isArray(value)) { respond(res, 400, { code: 'INVALID_JSON' }); return null; }
    return value as Record<string, unknown>;
  } catch { respond(res, 400, { code: 'INVALID_JSON' }); return null; }
}

export function onlyKeys(body: Record<string, unknown>, allowed: string[]): boolean {
  const keys = Object.keys(body);
  return keys.length <= allowed.length && keys.every(key => allowed.includes(key));
}

export function mapWrite(row: Record<string, unknown> | null | undefined): { status: number; body: object } | null {
  if (!row) return null;
  if (row.error === 'forbidden') return { status: 403, body: { code: 'FORBIDDEN' } };
  if (row.error === 'not_found') return { status: 404, body: { code: 'NOT_FOUND' } };
  if (row.error === 'table_unavailable') return { status: 409, body: { code: 'TABLE_UNAVAILABLE', status: row.status } };
  if (row.error === 'session_closed') return { status: 409, body: { code: 'SESSION_CLOSED', state: row.state } };
  if (row.error === 'pending_drafts') return { status: 409, body: { code: 'BILL_PENDING_DRAFTS' } };
  if (row.error === 'idempotency_conflict') return { status: 409, body: { code: 'IDEMPOTENCY_CONFLICT' } };
  if (row.error === 'invalid') return { status: 409, body: { code: 'ITEM_STATE_CONFLICT' } };
  return null;
}

export function sqlError(error: unknown): TenantAccessError | null {
  if (!error || typeof error !== 'object' || !('code' in error)) return null;
  const code = String(error.code);
  if (code === 'P0001' && 'message' in error && error.message === 'FOOD_INSUFFICIENT_STOCK')
    return new TenantAccessError(409, 'INSUFFICIENT_STOCK');
  if (code === 'P0001' && 'message' in error && error.message === 'FOOD_STOCK_SOURCE_CONFLICT')
    return new TenantAccessError(409, 'STOCK_SOURCE_CONFLICT');
  if (code === 'P0001' && 'message' in error && error.message === 'FOOD_PARTIAL_CLOSURE_REQUIRED')
    return new TenantAccessError(409,'PARTIAL_PAYMENT_EXISTS');
  if (code === 'P0001' && 'message' in error && error.message === 'FOOD_PARTIAL_QUOTE_FROZEN')
    return new TenantAccessError(409,'PARTIAL_QUOTE_FROZEN');
  if (code === '22023') return new TenantAccessError(400, 'INVALID_INPUT');
  if (code === '23505') return new TenantAccessError(409, 'SESSION_CONFLICT');
  if (code === '55P03') return new TenantAccessError(503, 'UNAVAILABLE');
  return null;
}
