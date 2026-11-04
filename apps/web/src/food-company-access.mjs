export class FoodAccessError extends Error {
  constructor(status) { super('Acesso indisponível'); this.status = status; }
}

async function getJson(fetcher, url, signal) {
  const response = await fetcher(url, { credentials: 'include', cache: 'no-store', signal });
  if (!response.ok) throw new FoodAccessError(response.status);
  return response.json();
}

function validEntry(entry) {
  return entry && typeof entry.id === 'string' && entry.id.length > 0 && typeof entry.name === 'string' && entry.name.trim().length > 0;
}
function validCursor(cursor) { return cursor === null || (typeof cursor === 'string' && cursor.length > 0); }

export async function getFoodCompanies(fetcher, signal) {
  const tenants = []; let tenantCursor = null; const seenTenantCursors = new Set();
  do {
    if (seenTenantCursors.size >= 100 || seenTenantCursors.has(tenantCursor)) throw new Error('Paginação inválida');
    seenTenantCursors.add(tenantCursor);
    const result = await getJson(fetcher, `/api/tenant-contexts${tenantCursor ? `?cursor=${encodeURIComponent(tenantCursor)}` : ''}`, signal);
    if (!result || !Array.isArray(result.tenants) || !result.tenants.every(validEntry) || !validCursor(result.nextCursor)) throw new Error('Resposta inválida');
    tenants.push(...result.tenants); tenantCursor = result.nextCursor;
  } while (tenantCursor);
  const companies = []; const seenCompanies = new Set();
  for (const tenant of tenants) {
    let cursor = null; const seenCursors = new Set();
    do {
      if (seenCursors.size >= 100 || seenCursors.has(cursor)) throw new Error('Paginação inválida');
      seenCursors.add(cursor);
      const result = await getJson(fetcher, `/api/tenant-contexts/${encodeURIComponent(tenant.id)}${cursor ? `?companyCursor=${encodeURIComponent(cursor)}` : ''}`, signal);
      if (!result || !Array.isArray(result.companies) || !result.companies.every(company => validEntry(company) && typeof company.isFood === 'boolean') || !validCursor(result.nextCompanyCursor)) throw new Error('Resposta inválida');
      for (const company of result.companies) {
        const key = `${tenant.id}:${company.id}`;
        if (seenCompanies.has(key)) throw new Error('Empresa duplicada');
        seenCompanies.add(key);
        if (!company.isFood) continue;
        companies.push({ id: company.id, name: company.name, tenantId: tenant.id, tenantName: tenant.name });
      }
      cursor = result.nextCompanyCursor;
    } while (cursor);
  }
  return companies;
}
