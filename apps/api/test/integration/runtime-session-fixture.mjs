// Test-only helper: SQL integrations must use the same active identity-session
// binding that withContext installs for authenticated HTTP requests.
import assert from 'node:assert/strict';

export async function bindActiveRuntimeSession(identityPool,client,userId,tenantId){
  const sessions=await identityPool.query(
    'SELECT id FROM public.session WHERE "userId"=$1 AND "expiresAt">clock_timestamp() ORDER BY "createdAt" DESC LIMIT 1',
    [userId]
  );
  const sessionId=sessions.rows[0]?.id;
  assert.ok(sessionId,'SQL fixture needs an authenticated session for '+userId);
  await client.query(
    "SELECT set_config('planora.user_id',$1,true),set_config('planora.tenant_id',$2,true),set_config('planora.session_id',$3,true)",
    [userId,tenantId,sessionId]
  );
}
