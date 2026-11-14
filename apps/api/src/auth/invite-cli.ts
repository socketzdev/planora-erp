import { createAuth } from './auth';
import { createInvitation, revokeInvitation } from './invitations';

async function main(): Promise<void> {
  const email = process.argv[2];
  const databaseUrl = process.env.DATABASE_URL;
  if (!email || !databaseUrl || process.argv.length !== 3) throw new Error('Uso: pnpm --filter @planora/api invite -- email@exemplo.com');
  const service = createAuth(databaseUrl);
  if (!service) throw new Error('Configure DATABASE_URL, IDENTITY_DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL e WEB_ORIGIN.');
  try {
    if (!await service.verifyMail()) throw new Error('Serviço SMTP indisponível ou não configurado.');
    const token = await createInvitation(service.identityPool, email, new Date(Date.now() + 24 * 60 * 60 * 1000));
    try { await service.sendInvitation(email, token); }
    catch { await revokeInvitation(service.identityPool, token); throw new Error('Envio de convite falhou; o convite foi invalidado.'); }
    console.log('Convite entregue ao transporte SMTP configurado.');
  } finally { await Promise.all([service.pool.end(),service.identityPool.end()]); }
}
main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : 'Falha ao criar convite.'); process.exitCode = 1; });
