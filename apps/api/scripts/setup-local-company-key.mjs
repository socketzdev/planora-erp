import { randomBytes, randomUUID } from 'node:crypto';
import { appendFile, lstat, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const environmentFile = fileURLToPath(new URL('../../../.env.local', import.meta.url));
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function localDatabase(value) {
  try {
    const url = new URL(value);
    return ['postgres:', 'postgresql:'].includes(url.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
      && url.pathname === '/planora_dev' && url.username === 'planora_migration' && !url.search && !url.hash;
  } catch { return false; }
}
function setting(content, name) {
  const matches = [...content.matchAll(new RegExp(`^[ \\t]*(?:export[ \\t]+)?${name}[ \\t]*=[ \\t]*([^\\r\\n]*)`, 'gm'))];
  if (matches.length > 1) throw new Error('Configuração duplicada no arquivo local.');
  return matches[0]?.[1]?.trim();
}
async function main() {
  if (process.env.NODE_ENV !== 'development' || !localDatabase(process.env.MIGRATION_DATABASE_URL)) throw new Error('Este comando exige NODE_ENV=development e o banco local planora_dev com papel de migração.');
  const metadata = await lstat(environmentFile);
  if (!metadata.isFile() || metadata.isSymbolicLink() || (metadata.mode & 0o077) !== 0 || (process.getuid && metadata.uid !== process.getuid())) throw new Error('O arquivo .env.local deve ser regular, pertencer ao usuário atual e ter permissão 600.');
  const content = await readFile(environmentFile, 'utf8');
  const existingId = setting(content, 'PLATFORM_WRITE_KEY_ID'); const existingSecret = setting(content, 'PLATFORM_WRITE_SECRET');
  if ((existingId === undefined) !== (existingSecret === undefined)) throw new Error('Configuração de escrita incompleta; revise o arquivo local sem compartilhar seus valores.');
  const client = new pg.Client({connectionString:process.env.MIGRATION_DATABASE_URL, connectionTimeoutMillis:5000});
  await client.connect();
  try {
    if (existingId !== undefined && existingSecret !== undefined) {
      const bytes = Buffer.from(existingSecret, 'base64url');
      if (!uuid.test(existingId) || bytes.length !== 32 || bytes.toString('base64url') !== existingSecret) throw new Error('Configuração de escrita inválida; revise o arquivo local sem compartilhar seus valores.');
      const matching = await client.query('SELECT enabled FROM public.platform_write_key WHERE id=$1 AND secret=$2', [existingId, bytes]);
      if (!matching.rows[0]?.enabled) throw new Error('A chave local não está ativa no banco; nenhuma configuração foi sobrescrita.');
      console.log('Chave local de cadastro já está configurada.');
      return;
    }
    const id = randomUUID(); const secret = randomBytes(32);
    await client.query('INSERT INTO public.platform_write_key (id,secret,enabled) VALUES ($1,$2,false)', [id,secret]);
    try { await appendFile(environmentFile, `\nPLATFORM_WRITE_KEY_ID=${id}\nPLATFORM_WRITE_SECRET=${secret.toString('base64url')}\n`, {mode:0o600}); }
    catch (error) { await client.query('DELETE FROM public.platform_write_key WHERE id=$1 AND enabled=false', [id]); throw error; }
    const activated = await client.query('UPDATE public.platform_write_key SET enabled=true WHERE id=$1 AND secret=$2 AND NOT enabled RETURNING id', [id,secret]);
    if (!activated.rowCount) throw new Error('Chave gravada localmente, mas não ativada. Execute novamente o comando após verificar o banco.');
    console.log('Chave local de cadastro criada e ativada sem exibir seus valores.');
  } finally { await client.end(); }
}
main().catch(error => { console.error(error instanceof Error && !/password|secret|connection string/i.test(error.message) ? error.message : 'Não foi possível configurar a chave local.'); process.exitCode=1; });
