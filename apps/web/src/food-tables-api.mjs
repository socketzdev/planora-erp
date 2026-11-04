export class FoodTablesError extends Error {
  constructor(status, code = 'UNAVAILABLE') { super('Não foi possível consultar as mesas.'); this.status = status; this.code = code; }
}

const branchesEndpoint = company => `/api/tenant-contexts/${encodeURIComponent(company.tenantId)}/companies/${encodeURIComponent(company.id)}/branches`;
const endpoint = (company, branchId) => `${branchesEndpoint(company)}/${encodeURIComponent(branchId)}/food/tables`;
const validTable = table => table && typeof table.id === 'string' && table.id.length > 0 && typeof table.name === 'string' && table.name.length > 0 && typeof table.area === 'string' && table.area.length > 0 && (table.capacity === null || (Number.isInteger(table.capacity) && table.capacity >= 1 && table.capacity <= 30));

async function responseJson(response) {
  let data;
  try { data = await response.json(); } catch { throw new FoodTablesError(response.status); }
  if (!response.ok) throw new FoodTablesError(response.status, typeof data?.code === 'string' ? data.code : 'UNAVAILABLE');
  return data;
}

export async function getFoodBranches(fetcher, company, signal) {
  const branches = [], seenIds = new Set(), seenCursors = new Set(); let cursor = null;
  do {
    if (seenCursors.size >= 100 || seenCursors.has(cursor)) throw new FoodTablesError(503, 'INVALID_RESPONSE');
    seenCursors.add(cursor);
    const response = await fetcher(`${branchesEndpoint(company)}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, { credentials: 'include', cache: 'no-store', signal });
    const data = await responseJson(response);
    if (!data || !Array.isArray(data.branches) || !(data.nextCursor === null || (typeof data.nextCursor === 'string' && data.nextCursor.length > 0))) throw new FoodTablesError(503, 'INVALID_RESPONSE');
    for (const branch of data.branches) {
      if (!branch || typeof branch.id !== 'string' || !branch.id || typeof branch.name !== 'string' || !branch.name.trim() || seenIds.has(branch.id)) throw new FoodTablesError(503, 'INVALID_RESPONSE');
      seenIds.add(branch.id); branches.push({ id: branch.id, name: branch.name });
    }
    cursor = data.nextCursor;
  } while (cursor);
  return branches;
}

export async function getFoodTables(fetcher, company, branchId, signal) {
  const tables = [], seenIds = new Set(), seenCursors = new Set();
  let cursor = null, canManage;
  do {
    if (seenCursors.size >= 100 || seenCursors.has(cursor)) throw new FoodTablesError(503, 'INVALID_RESPONSE');
    seenCursors.add(cursor);
    const response = await fetcher(`${endpoint(company, branchId)}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, { credentials: 'include', cache: 'no-store', signal });
    const data = await responseJson(response);
    if (!data || !Array.isArray(data.tables) || !data.tables.every(validTable) || typeof data.canManage !== 'boolean' || !(data.nextCursor === null || (typeof data.nextCursor === 'string' && data.nextCursor.length > 0)) || (canManage !== undefined && data.canManage !== canManage)) throw new FoodTablesError(503, 'INVALID_RESPONSE');
    for (const table of data.tables) {
      if (seenIds.has(table.id)) throw new FoodTablesError(503, 'INVALID_RESPONSE');
      seenIds.add(table.id); tables.push(table);
    }
    canManage = data.canManage; cursor = data.nextCursor;
  } while (cursor);
  return { tables, canManage };
}

export async function createFoodTable(fetcher, company, branchId, table, key) {
  const response = await fetcher(endpoint(company, branchId), { method: 'POST', credentials: 'include', cache: 'no-store', headers: { 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify(table) });
  const data = await responseJson(response);
  if (!data || !validTable(data.table) || typeof data.replayed !== 'boolean') throw new FoodTablesError(503, 'INVALID_RESPONSE');
  return data;
}
