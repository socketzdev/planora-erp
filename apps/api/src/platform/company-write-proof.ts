import { createHash, createHmac, randomUUID } from 'node:crypto';

type WriteContext = { actor: string; session: string; grantId: string; mfaGeneration: string; roleState: string };

export function createCompanyWriteProof(context: WriteContext, payload: string, key: string, keyId: string, secret: string | undefined, action: 'company.create' | 'company.details' | 'company.update' | 'company.attempt' | 'company.provision.retry' | 'platform.session.revoke' | 'owner.link' | 'owner.revoke' | 'commercial.plan.save' | 'commercial.contract.assign' | 'company.activate' = 'company.create', proofExpiresAt?:number): {assertion: string; signature: string} | null {
  if (!secret || !/^[A-Za-z0-9_-]{43}$/.test(secret)) return null;
  if (action==='platform.session.revoke' && (!Number.isSafeInteger(proofExpiresAt) || (proofExpiresAt ?? 0)<1)) return null;
  const bytes = Buffer.from(secret, 'base64url');
  if (bytes.length !== 32 || bytes.toString('base64url') !== secret) return null;
  const assertion = JSON.stringify({ version:1, action, actor:context.actor, session:context.session,
    grant:context.grantId, mfa:context.mfaGeneration, roles:context.roleState, key, keyId, nonce:randomUUID(),
    issuedAt:Date.now(), ...(action==='platform.session.revoke' ? {proofExpiresAt} : {}), payloadHash:createHash('sha256').update(payload, 'utf8').digest('hex') });
  return { assertion, signature:createHmac('sha256', bytes).update(assertion, 'utf8').digest('hex') };
}
