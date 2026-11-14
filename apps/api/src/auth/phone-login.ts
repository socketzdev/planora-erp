import type { Pool } from 'pg';

// Only globally unambiguous E.164 identifiers are accepted. A number is not a
// verified identity until a separate, authorized proof has established ownership.
export function normalizePhoneIdentifier(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 32 || !/^\+[0-9().\s-]+$/.test(value)) return null;
  const digits=value.replace(/[().\s-]/g,'');
  return /^\+[1-9][0-9]{7,14}$/.test(digits) ? digits : null;
}

export async function findVerifiedPhoneEmail(pool: Pool, phone: string): Promise<string | null> {
  if (!normalizePhoneIdentifier(phone) || phone !== normalizePhoneIdentifier(phone)) return null;
  const result=await pool.query<{email:string}>(
    'SELECT email FROM public."user" WHERE "phoneNumber"=$1 AND "phoneNumberVerified"=true LIMIT 1',
    [phone]
  );
  return result.rows[0]?.email ?? null;
}
