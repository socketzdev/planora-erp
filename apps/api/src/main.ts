import 'reflect-metadata';
import { Controller, Get, Injectable, Module, OnApplicationShutdown, ServiceUnavailableException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { Pool } from 'pg';
import { toNodeHandler } from 'better-auth/node';
import { createAuth } from './auth/auth';
import { invitationInfo, invitationAccept } from './auth/invitation-http';
import { platformAccess, platformOverview, platformEcosystems, platformCompanyOptions, platformRoles, verifyPlatformMfa, guardTwoFactor } from './auth/platform-mfa';
import { clientIp, prepareAuthBody } from './auth/request-security';
import { guardLoginAttempt } from './auth/login-throttle';
import { revokePlatformSession } from './auth/platform-sessions';
import { tenantList, tenantContext, tenantBranches } from './auth/tenant-context';
import { companyDirectory, companyMetrics } from './platform/company-directory';
import { createControlPool } from './platform/control-database';
import { createCompany } from './platform/company-create';
import { companyDetails, updateCompany, retryProvision } from './platform/company-details';
import { companyAttempt } from './platform/company-attempt';
import { createOwnerLink, revokeOwnerLink, listMyOwnerLinks, acceptOwnerLink, refuseOwnerLink } from './platform/owner-link';
import { createFoodTable, listFoodTables, foodSummary } from './food/tables';
import { createFoodProduct, updateFoodProduct, listFoodProducts } from './food/products';
import { foodFinance, foodReport, listFoodOrders } from './food/reports';
import { createFoodCustomer, listFoodCustomers, updateFoodCustomer } from './food/customers';
import { adjustFoodStock, createFoodStockItem, listFoodStock } from './food/stock';
import { getFoodConfig, setFoodConfig } from './food/config';
import { getFoodSession, openFoodSession, addSessionItem, updateSessionItem, removeSessionItem, sendSessionItems, advanceSessionItem, requestSessionBill, setSessionFeeWaiver, closeFoodSession, transferFoodSession, listKitchen } from './food/sessions';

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
  const controlPool = createControlPool(process.env.DATABASE_URL, process.env.PLATFORM_CONTROL_DATABASE_URL);
  const adapter = app.getHttpAdapter().getInstance();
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
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/food/summary', (req: Parameters<typeof foodSummary>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void foodSummary(req, res, authService);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables', (req: Parameters<typeof listFoodTables>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void listFoodTables(req, res, authService);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables', (req: Parameters<typeof createFoodTable>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void createFoodTable(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.patch('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/products/:productId', (req: Parameters<typeof updateFoodProduct>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void updateFoodProduct(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/customers', (req: Parameters<typeof listFoodCustomers>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); req.resume(); return; }
    void listFoodCustomers(req, res, authService);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/customers', (req: Parameters<typeof createFoodCustomer>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void createFoodCustomer(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.patch('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/customers/:customerId', (req: Parameters<typeof updateFoodCustomer>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void updateFoodCustomer(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/stock', (req: Parameters<typeof listFoodStock>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); req.resume(); return; }
    void listFoodStock(req, res, authService);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/stock', (req: Parameters<typeof createFoodStockItem>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void createFoodStockItem(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/stock/:itemId/adjust', (req: Parameters<typeof adjustFoodStock>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void adjustFoodStock(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/food/orders', (req: Parameters<typeof listFoodOrders>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); req.resume(); return; }
    void listFoodOrders(req, res, authService);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/food/finance', (req: Parameters<typeof foodFinance>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); req.resume(); return; }
    void foodFinance(req, res, authService);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/food/reports', (req: Parameters<typeof foodReport>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); req.resume(); return; }
    void foodReport(req, res, authService);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/kitchen', (req: Parameters<typeof listKitchen>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void listKitchen(req, res, authService);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session', (req: Parameters<typeof getFoodSession>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void getFoodSession(req, res, authService);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session', (req: Parameters<typeof openFoodSession>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void openFoodSession(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session/items', (req: Parameters<typeof addSessionItem>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void addSessionItem(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.patch('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session/items/:itemId', (req: Parameters<typeof updateSessionItem>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void updateSessionItem(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.delete('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session/items/:itemId', (req: Parameters<typeof removeSessionItem>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void removeSessionItem(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session/send', (req: Parameters<typeof sendSessionItems>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void sendSessionItems(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session/items/:itemId/advance', (req: Parameters<typeof advanceSessionItem>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void advanceSessionItem(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session/request-bill', (req: Parameters<typeof requestSessionBill>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void requestSessionBill(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session/service-fee', (req: Parameters<typeof setSessionFeeWaiver>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void setSessionFeeWaiver(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session/close', (req: Parameters<typeof closeFoodSession>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void closeFoodSession(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session/transfer', (req: Parameters<typeof transferFoodSession>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void transferFoodSession(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/products', (req: Parameters<typeof listFoodProducts>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void listFoodProducts(req, res, authService);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/products', (req: Parameters<typeof createFoodProduct>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void createFoodProduct(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/config', (req: Parameters<typeof getFoodConfig>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void getFoodConfig(req, res, authService);
  });
  adapter.put('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/config', (req: Parameters<typeof setFoodConfig>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void setFoodConfig(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.get('/api/platform/access', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void platformAccess(req, res, authService);
  });
  adapter.get('/api/platform/companies', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void companyDirectory(req, res, authService, controlPool);
  });
  adapter.post('/api/platform/companies', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void createCompany(req, res, authService, controlPool, process.env.WEB_ORIGIN);
  });
  adapter.post('/api/platform/company-attempts/:kind/:key', (req: Parameters<typeof companyAttempt>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void companyAttempt(req, res, authService, controlPool, process.env.WEB_ORIGIN);
  });
  adapter.get('/api/platform/companies/:tenantId/:companyId', (req: Parameters<typeof companyDetails>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void companyDetails(req, res, authService, controlPool);
  });
  adapter.patch('/api/platform/companies/:tenantId/:companyId', (req: Parameters<typeof updateCompany>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void updateCompany(req, res, authService, controlPool, process.env.WEB_ORIGIN);
  });
  adapter.post('/api/platform/companies/:tenantId/:companyId/provision-retry', (req: Parameters<typeof retryProvision>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void retryProvision(req,res,authService,controlPool,process.env.WEB_ORIGIN);
  });
  adapter.post('/api/platform/companies/:tenantId/:companyId/owner-link', (req: Parameters<typeof createOwnerLink>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void createOwnerLink(req,res,authService,controlPool,process.env.WEB_ORIGIN);
  });
  adapter.post('/api/platform/companies/:tenantId/:companyId/owner-link/revoke', (req: Parameters<typeof revokeOwnerLink>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void revokeOwnerLink(req,res,authService,controlPool,process.env.WEB_ORIGIN);
  });
  adapter.get('/api/owner-links', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void listMyOwnerLinks(req,res,authService);
  });
  adapter.post('/api/owner-links/:id/accept', (req: Parameters<typeof acceptOwnerLink>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void acceptOwnerLink(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.post('/api/owner-links/:id/refuse', (req: Parameters<typeof refuseOwnerLink>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void refuseOwnerLink(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.get('/api/platform/company-metrics', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void companyMetrics(req, res, authService, controlPool);
  });
  adapter.get('/api/platform/overview', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void platformOverview(req, res, authService);
  });
  adapter.get('/api/platform/ecosystems', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void platformEcosystems(req, res, authService);
  });
  adapter.get('/api/platform/company-options', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void platformCompanyOptions(req, res, authService);
  });
  adapter.get('/api/platform/roles', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void platformRoles(req, res, authService);
  });
  adapter.post('/api/platform/verify-mfa', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); return; }
    void verifyPlatformMfa(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.post('/api/platform/sessions/:sessionId/revoke', (req: Parameters<typeof revokePlatformSession>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) {res.writeHead(503).end();req.resume();return;}
    void revokePlatformSession(req,res,authService,controlPool,process.env.WEB_ORIGIN);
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
    // Only a configured proxy can supply the client address; it must overwrite this header.
    req.headers['x-planora-peer-ip'] = clientIp(req.socket.remoteAddress, req.headers['x-planora-client-ip'], process.env.PLANORA_TRUSTED_PROXY_IP);
    if (!req.headers['x-planora-peer-ip']) { res.writeHead(503).end(); req.resume(); return; }
    if (!await prepareAuthBody(req, res)) return;
    const path = new URL(req.url ?? '/', 'http://localhost').pathname.replace(/\/+$/, '');
    if (path === '/api/auth/sign-up/email') { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ message: 'Cadastro disponível somente por convite.' })); return; }
    if (['/api/auth/get-access-token','/api/auth/refresh-token'].includes(path)) { res.writeHead(404, { 'content-type':'application/json','cache-control':'no-store' }); res.end(JSON.stringify({ message:'Rota indisponível.' })); return; }
    if (!handler || (path === '/api/auth/request-password-reset' && !authService?.smtpConfigured)) { res.writeHead(503, { 'content-type': 'application/json' }); res.end(JSON.stringify({ message: 'Serviço de autenticação indisponível.' })); return; }
    if (path === '/api/auth/sign-in/email' && authService && process.env.BETTER_AUTH_SECRET && process.env.WEB_ORIGIN && !await guardLoginAttempt(req,res,authService.pool,process.env.BETTER_AUTH_SECRET,process.env.WEB_ORIGIN)) return;
    if (path === '/api/auth/request-password-reset' && !(await authService!.verifyMail())) { res.writeHead(503, { 'content-type': 'application/json' }); res.end(JSON.stringify({ message: 'Serviço de autenticação indisponível.' })); return; }
    if (path.startsWith('/api/auth/two-factor/') && authService && process.env.WEB_ORIGIN && !await guardTwoFactor(req, res, authService, path, process.env.WEB_ORIGIN)) return;
    await handler(req, res);
  });
  app.getHttpServer().on('close', () => { if (authService) void authService.pool.end(); if (controlPool) void controlPool.end(); });
  app.enableShutdownHooks();
  await app.listen(port, '127.0.0.1');
}
bootstrap().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Falha ao iniciar API');
  process.exitCode = 1;
});
