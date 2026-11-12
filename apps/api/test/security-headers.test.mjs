import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
// Structural guard: security middleware must be registered BEFORE auth, tenant, and platform routes.
test('headers de segurança para APIs são registrados antes dos endpoints',async()=>{
  const file=await readFile(new URL('../src/main.ts',import.meta.url),'utf8');
  const security=file.indexOf("adapter.use('/api'");
  const auth=file.indexOf("adapter.all('/api/auth/");
  const platform=file.indexOf("registerPlatformRoutes(app");
  assert.ok(security>0&&security<auth&&security<platform);
  for(const header of ['cache-control','x-content-type-options','x-frame-options','referrer-policy','cross-origin-resource-policy','content-security-policy','permissions-policy','strict-transport-security'])
    assert.ok(file.includes(`res.setHeader('${header}'`),`header não está configurado: ${header}`);
});
