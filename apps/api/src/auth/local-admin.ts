import { randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import { Client } from 'pg';
import { z } from 'zod';

type LocalAccount = { name: string; email: string; password: string };

export function validLocalAdministratorDatabase(connectionString: string, mode: string): boolean {
  if (mode !== 'development' && mode !== 'test') return false;
  try {
    const url = new URL(connectionString);
    const database = mode === 'test' ? '/planora_test' : '/planora_dev';
    return ['postgres:', 'postgresql:'].includes(url.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
      && url.pathname === database && url.username === 'planora_migration' && !url.search && !url.hash;
  } catch { return false; }
}

// Development-only bootstrap; it never modifies an existing account.
export async function createLocalAdministrator(connectionString: string, input: LocalAccount, mode: string): Promise<void> {
  if (!validLocalAdministratorDatabase(connectionString, mode)) throw new Error('O bootstrap exige banco local isolado de desenvolvimento.');
  const name = input.name.trim(); const email = input.email.trim().toLowerCase(); const password = input.password;
  if (!name || name.length > 80 || email.length > 254 || !z.email().safeParse(email).success
      || password.length < 12 || password.length > 128 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) throw new Error('Nome, e-mail ou senha inválidos.');
  const hash = await hashPassword(password);
  const client = new Client({ connectionString, connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('planora.audit_reason', $1, true)", ['Bootstrap local de desenvolvimento']);
    const id = randomUUID();
    await client.query('INSERT INTO public."user" (id, name, email, "emailVerified") VALUES ($1, $2, $3, true)', [id, name, email]);
    await client.query('INSERT INTO public.account (id, "accountId", "providerId", "userId", password, "updatedAt") VALUES ($1, $2, $3, $2, $4, now())', [randomUUID(), id, 'credential', hash]);
    await client.query('INSERT INTO public.platform_administrator (user_id) VALUES ($1)', [id]);
    await client.query('INSERT INTO public.platform_administrator_role (user_id, role_id) VALUES ($1, $2)', [id, 'platform_admin']);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') throw new Error('Já existe uma conta com esse e-mail. Nenhuma alteração foi feita.');
    throw error;
  } finally { await client.end(); }
}
