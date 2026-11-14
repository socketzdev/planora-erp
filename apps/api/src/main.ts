import 'reflect-metadata';
import { Controller, Get, Injectable, Module, OnApplicationShutdown, ServiceUnavailableException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { Pool } from 'pg';
import { toNodeHandler } from 'better-auth/node';
import { createAuth } from './auth/auth';
import { authorizePasskeyEnrollment, guardPasskeyEnrollment } from './auth/passkey-security';
import { phoneProofStart, phoneProofStatus, phoneProofFinish, phoneWebhookReceive, phoneWebhookChallenge } from './auth/phone-verification';
import { invitationInfo, invitationAccept } from './auth/invitation-http';
import { guardTwoFactor } from './auth/platform-mfa';
import { clientIp, prepareAuthBody } from './auth/request-security';
import { guardLoginAttempt } from './auth/login-throttle';
import { normalizePhoneIdentifier, findVerifiedPhoneEmail } from './auth/phone-login';
import { randomUUID } from 'node:crypto';
import { tenantList, tenantContext, tenantBranches } from './auth/tenant-context';
import { createControlPool } from './platform/control-database';
import { registerFoodRoutes } from './routes/food-routes';
import { registerPlatformRoutes } from './routes/platform-routes';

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
  if(process.env.NODE_ENV==='production'&&!authService) throw new Error('Identidade dedicada e autenticação obrigatórias em produção.');
  const controlPool = createControlPool(process.env.DATABASE_URL, process.env.PLATFORM_CONTROL_DATABASE_URL, process.env.IDENTITY_DATABASE_URL);
  if (process.env.NODE_ENV === 'production' && !controlPool) throw new Error('PLATFORM_CONTROL_DATABASE_URL deve usar a credencial administrativa independente em produção.');
  const adapter = app.getHttpAdapter().getInstance();
  // Defesa em profundidade em toda a API, inclusive respostas de autenticação.
  // CSP apenas impede embed: não bloqueia callbacks OAuth que possam servir HTML.
  adapter.use('/api', (_req: import('http').IncomingMessage, res: import('http').ServerResponse, next: () => void) => {
    res.setHeader('cache-control','no-store');
    res.setHeader('x-content-type-options','nosniff');
    res.setHeader('x-frame-options','DENY');
    res.setHeader('referrer-policy','no-referrer');
    res.setHeader('cross-origin-resource-policy','same-origin');
    res.setHeader('content-security-policy',"frame-ancestors 'none'; base-uri 'none'");
    res.setHeader('permissions-policy','camera=(), microphone=(), geolocation=(), payment=()');
    if (process.env.NODE_ENV === 'production' && process.env.BETTER_AUTH_URL?.startsWith('https://'))
      res.setHeader('strict-transport-security','max-age=31536000; includeSubDomains');
    next();
  });
  const handler = authService ? toNodeHandler(authService.auth) : null;
  adapter.get('/api/tenant-contexts', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void tenantList(req, res, authService);
  });
  adapter.get('/api/tenant-contexts/:tenantId', (req: Parameters<typeof tenantContext>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void tenantContext(req, res, authService);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches', (req: Parameters<typeof tenantBranches>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void tenantBranches(req, res, authService);
  });
  registerFoodRoutes(app, authService);
  registerPlatformRoutes(app, authService, controlPool);
  adapter.post('/api/passkeys/authorize', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => { void authorizePasskeyEnrollment(req,res,authService); });

  adapter.get('/api/phone-verification/status', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => { void phoneProofStatus(req,res,authService); });
  adapter.post('/api/phone-verification/start', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => { void phoneProofStart(req,res,authService); });
  adapter.post('/api/phone-verification/finish', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => { void phoneProofFinish(req,res,authService,'finish'); });
  adapter.post('/api/phone-verification/cancel', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => { void phoneProofFinish(req,res,authService,'cancel'); });
  // Public Meta callback: signed, bounded, inbound-only. No API admin credentials.
  adapter.get('/api/whatsapp/webhook', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => { phoneWebhookChallenge(req,res); });
  adapter.post('/api/whatsapp/webhook', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => { void phoneWebhookReceive(req,res,authService); });
  adapter.get('/api/invitations/:token', (req: Parameters<typeof invitationInfo>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void invitationInfo(req, res, authService.identityPool);
  });
  adapter.post('/api/invitations/:token/accept', (req: Parameters<typeof invitationAccept>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); return; }
    void invitationAccept(req, res, authService.identityPool, process.env.WEB_ORIGIN);
  });
  adapter.get('/api/auth/capabilities', (_req: import('http').IncomingMessage, res: import('http').ServerResponse) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ google: Boolean(authService?.googleConfigured), phoneLogin: Boolean(authService), ...(authService?.passkeysConfigured ? { passkeys: true } : {}) })); });
  adapter.all('/api/auth/*splat', async (req: import('http').IncomingMessage, res: import('http').ServerResponse) => {
    // Only a configured proxy can supply the client address; it must overwrite this header.
    req.headers['x-planora-peer-ip'] = clientIp(req.socket.remoteAddress, req.headers['x-planora-client-ip'], process.env.PLANORA_TRUSTED_PROXY_IP);
    if (!req.headers['x-planora-peer-ip']) { res.writeHead(503).end(); req.resume(); return; }
    if (!await prepareAuthBody(req, res)) return;
    const path = new URL(req.url ?? '/', 'http://localhost').pathname.replace(/\/+$/, '');
    if (path === '/api/auth/sign-up/email') { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ message: 'Cadastro disponível somente por convite.' })); return; }
    if (['/api/auth/get-access-token','/api/auth/refresh-token'].includes(path)) { res.writeHead(404, { 'content-type':'application/json','cache-control':'no-store' }); res.end(JSON.stringify({ message:'Rota indisponível.' })); return; }
    if (!handler || (path === '/api/auth/request-password-reset' && !authService?.smtpConfigured)) { res.writeHead(503, { 'content-type': 'application/json' }); res.end(JSON.stringify({ message: 'Serviço de autenticação indisponível.' })); return; }
    if (path === '/api/auth/sign-in/phone') {
      if (!authService || !process.env.BETTER_AUTH_SECRET || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); return; }
      if (!await guardLoginAttempt(req,res,authService.pool,process.env.BETTER_AUTH_SECRET,process.env.WEB_ORIGIN)) return;
      let body: unknown;
      try { body=JSON.parse((req as import('http').IncomingMessage & {body:string}).body) as unknown; } catch {}
      const input=body && typeof body==='object' && !Array.isArray(body) ? body as Record<string,unknown> : {};
      const phone=normalizePhoneIdentifier(input.phoneNumber);
      if (!phone || typeof input.password!=='string' || input.password.length<1 || input.password.length>128
          || (input.rememberMe!==undefined && typeof input.rememberMe!=='boolean')) {
        res.writeHead(400,{'content-type':'application/json','cache-control':'no-store'}).end(JSON.stringify({message:'Dados inválidos.'})); return;
      }
      let email: string | null;
      try { email=await findVerifiedPhoneEmail(authService.identityPool,phone); }
      catch { res.writeHead(503).end(); return; }
      // Delegate credential verification, MFA and cookie issuance to the existing Better Auth handler.
      // A random impossible-to-own address preserves the same unknown-credential response.
      (req as import('http').IncomingMessage & {body:string}).body=JSON.stringify({
        email:email ?? `missing-${randomUUID()}@nonexistent.invalid`,
        password:input.password,rememberMe:input.rememberMe===true
      });
      req.url='/api/auth/sign-in/email';
    } else if (path === '/api/auth/sign-in/email' && authService && process.env.BETTER_AUTH_SECRET
        && process.env.WEB_ORIGIN && !await guardLoginAttempt(req,res,authService.pool,process.env.BETTER_AUTH_SECRET,process.env.WEB_ORIGIN)) return;
    if (path === '/api/auth/request-password-reset' && !(await authService!.verifyMail())) { res.writeHead(503, { 'content-type': 'application/json' }); res.end(JSON.stringify({ message: 'Serviço de autenticação indisponível.' })); return; }
    if (path.startsWith('/api/auth/two-factor/') && authService && process.env.WEB_ORIGIN && !await guardTwoFactor(req, res, authService, path, process.env.WEB_ORIGIN)) return;
    if (!await guardPasskeyEnrollment(req,res,authService,path)) return;
    await handler(req, res);
  });
  app.getHttpServer().on('close', () => { if (authService){void authService.pool.end();void authService.identityPool.end();} if (controlPool) void controlPool.end(); });
  app.enableShutdownHooks();
  await app.listen(port, '127.0.0.1');
}
bootstrap().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Falha ao iniciar API');
  process.exitCode = 1;
});
