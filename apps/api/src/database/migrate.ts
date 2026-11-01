import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

async function main(): Promise<void> {
  const connectionString = process.env.MIGRATION_DATABASE_URL;
  if (!connectionString) throw new Error('MIGRATION_DATABASE_URL é obrigatória.');
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5000 });
  try { await migrate(drizzle(pool), { migrationsFolder: './migrations' }); }
  finally { await pool.end(); }
}
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Falha na migração');
  process.exitCode = 1;
});
