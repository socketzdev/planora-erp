import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import type { Pool } from 'pg';

const invalidInvitation = () => new Error('Convite inválido, expirado ou já utilizado.');
const digest = (token: string): string | null => /^[A-Za-z0-9_-]{43}$/.test(token) ? createHash('sha256').update(token).digest('hex') : null;

/** Internal administrative operation. Never expose this function without an authorization policy. */
export async function createInvitation(pool: Pool, email: string, expiresAt: Date): Promise<string> {
  const normalized = email.trim().toLowerCase();
  if (!normalized || normalized.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) || !Number.isFinite(expiresAt.getTime())) throw new Error('Dados do convite inválidos.');
  const token = randomBytes(32).toString('base64url');
  await pool.query('INSERT INTO public.planora_invitation (id, token_hash, email, expires_at) VALUES ($1, $2, $3, $4)', [randomUUID(), digest(token), normalized, expiresAt]);
  return token;
}

export async function getInvitation(pool: Pool, token: string): Promise<{email: string} | null> {
  const tokenHash = digest(token);
  if (!tokenHash) return null;
  const result = await pool.query<{email: string}>('SELECT email FROM public.planora_invitation WHERE token_hash = $1 AND used_at IS NULL AND expires_at > clock_timestamp()', [tokenHash]);
  return result.rows[0] ?? null;
}

export async function acceptInvitation(pool: Pool, token: string, name: string, password: string): Promise<void> {
  const tokenHash = digest(token);
  const cleanedName = name.trim();
  if (!tokenHash) throw invalidInvitation();
  if (!cleanedName || cleanedName.length > 80 || password.length < 8 || password.length > 128 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) throw new Error('Nome ou senha inválidos.');
  if (!await getInvitation(pool, token)) throw invalidInvitation();
  const hashed = await hashPassword(password);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query<{id: string; email: string}>('SELECT id, email FROM public.planora_invitation WHERE token_hash = $1 AND used_at IS NULL AND expires_at > clock_timestamp() FOR UPDATE', [tokenHash]);
    if (!result.rowCount) throw invalidInvitation();
    const { id: invitationId, email } = result.rows[0];
    const id = randomUUID();
    await client.query('INSERT INTO public."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ($1, $2, $3, true, now(), now())', [id, cleanedName, email]);
    await client.query('INSERT INTO public.account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt") VALUES ($1, $2, $3, $2, $4, now(), now())', [randomUUID(), id, 'credential', hashed]);
    await client.query('UPDATE public.planora_invitation SET used_at = clock_timestamp() WHERE id = $1', [invitationId]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') throw invalidInvitation();
    throw error;
  } finally { client.release(); }
}

export async function revokeInvitation(pool: Pool, token: string): Promise<void> {
  const tokenHash = digest(token);
  if (tokenHash) await pool.query('UPDATE public.planora_invitation SET used_at = clock_timestamp() WHERE token_hash = $1 AND used_at IS NULL', [tokenHash]);
}
