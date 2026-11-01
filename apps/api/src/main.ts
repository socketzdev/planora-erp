import 'reflect-metadata';
import { Controller, Get, Injectable, Module, OnApplicationShutdown, ServiceUnavailableException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { Pool } from 'pg';
import { fromNodeHeaders, toNodeHandler } from 'better-auth/node';
import { createAuth } from './auth/auth';
import { invitationInfo, invitationAccept } from './auth/invitation-http';

@Injectable()
class DatabaseService implements OnApplicationShutdown {
  private readonly pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 2000 });
  private readonly db = drizzle(this.pool);
  async check(): Promise<void> { await this.db.execute(sql`SELECT 1`); }
  async onApplicationShutdown(): Promise<void> { await this.pool.end(); }
}
@Controller()
class HealthController {
  constructor(private readonly database: DatabaseService) {}
  @Get('health')
  health(): { status: string } { return { status: 'ok' }; }
  @Get('ready')
  async ready(): Promise<{ status: string }> {
    try { await this.database.check(); return { status: 'ok' }; }
    catch { throw new ServiceUnavailableException('Banco de dados indisponível.'); }
  }
}
@Module({ controllers: [HealthController], providers: [DatabaseService] })
class AppModule {}

async function bootstrap(): Promise<void> {
  const rawPort = process.env.PORT;
  const port = Number(rawPort);
  if (!rawPort || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT deve ser um número inteiro entre 1 e 65535.');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL é obrigatória.');
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  const authService = createAuth(process.env.DATABASE_URL);
  const adapter = app.getHttpAdapter().getInstance();
  const handler = authService ? toNodeHandler(authService.auth) : null;
  adapter.get('/api/platform/overview', async (req: import('http').IncomingMessage, res: import('http').ServerResponse) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!authService) { res.writeHead(503).end(JSON.stringify({ code: 'AUTH_UNAVAILABLE' })); return; }
    if (!req.headers.cookie) { res.writeHead(401, { 'content-type': 'application/json' }).end(JSON.stringify({ code: 'UNAUTHENTICATED' })); return; }
    try {
      const sessionResult = await authService.auth.api.getSession({ headers: fromNodeHeaders(req.headers), returnHeaders: true });
      const cookies = sessionResult?.headers?.getSetCookie() ?? [];
      if (cookies.length) res.setHeader('Set-Cookie', cookies);
      const session = sessionResult?.response;
      if (!session?.user) { res.writeHead(401, { 'content-type': 'application/json' }).end(JSON.stringify({ code: 'UNAUTHENTICATED' })); return; }
      const result = await authService.pool.query('SELECT 1 FROM public.platform_administrator WHERE user_id = $1 AND enabled = true', [session.user.id]);
      if (!result.rowCount) { res.writeHead(403, { 'content-type': 'application/json' }).end(JSON.stringify({ code: 'FORBIDDEN' })); return; }
      // Privileged access is fail-closed until session-level MFA has been verified.
      res.writeHead(503, { 'content-type': 'application/json' }).end(JSON.stringify({ code: 'MFA_NOT_AVAILABLE' }));
    } catch { res.writeHead(503, { 'content-type': 'application/json' }).end(JSON.stringify({ code: 'UNAVAILABLE' })); }
  });
  adapter.get('/api/invitations/:token', (req: Parameters<typeof invitationInfo>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void invitationInfo(req, res, authService.pool);
  });
  adapter.post('/api/invitations/:token/accept', (req: Parameters<typeof invitationAccept>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); return; }
    void invitationAccept(req, res, authService.pool, process.env.WEB_ORIGIN);
  });
  adapter.get('/api/auth/capabilities', (_req: import('http').IncomingMessage, res: import('http').ServerResponse) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ google: Boolean(authService?.googleConfigured) })); });
  adapter.all('/api/auth/*splat', async (req: import('http').IncomingMessage, res: import('http').ServerResponse) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (path === '/api/auth/sign-up/email') { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ message: 'Cadastro disponível somente por convite.' })); return; }
    if (!handler || (path === '/api/auth/request-password-reset' && !authService?.smtpConfigured)) { res.writeHead(503, { 'content-type': 'application/json' }); res.end(JSON.stringify({ message: 'Serviço de autenticação indisponível.' })); return; }
    if (path === '/api/auth/request-password-reset' && !(await authService!.verifyMail())) { res.writeHead(503, { 'content-type': 'application/json' }); res.end(JSON.stringify({ message: 'Serviço de autenticação indisponível.' })); return; }
    await handler(req, res);
  });
  app.getHttpServer().on('close', () => { if (authService) void authService.pool.end(); });
  app.enableShutdownHooks();
  await app.listen(port, '127.0.0.1');
}
bootstrap().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Falha ao iniciar API');
  process.exitCode = 1;
});
