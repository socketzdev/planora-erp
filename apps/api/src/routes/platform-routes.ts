import type { INestApplication } from '@nestjs/common';
import { createAuth } from '../auth/auth';
import { platformAIChat } from '../ai/platform';
import {activationReadiness} from '../platform/activation-readiness';
import {approveCompanyActivation} from '../platform/company-activation';
import { createControlPool } from '../platform/control-database';
import { platformAccess, platformOverview, platformEcosystems, platformCompanyOptions, platformRoles, verifyPlatformMfa, skipOptionalPlatformMfa } from '../auth/platform-mfa';
import { revokePlatformSession } from '../auth/platform-sessions';
import { companyDirectory, companyMetrics } from '../platform/company-directory';
import { platformOperations } from '../platform/operations';
import { readCommercialPlans,saveCommercialPlan } from '../platform/commercial-plans';
import { readCommercialContracts,saveCommercialContract } from '../platform/commercial-contracts';
import { createCompany } from '../platform/company-create';
import { companyDetails, updateCompany, retryProvision } from '../platform/company-details';
import { companyAttempt } from '../platform/company-attempt';
import { createOwnerLink, revokeOwnerLink, listMyOwnerLinks, acceptOwnerLink, refuseOwnerLink } from '../platform/owner-link';

/** Registra os endpoints administrativos e os vínculos de responsáveis. */
export function registerPlatformRoutes(app: INestApplication, authService: ReturnType<typeof createAuth>, controlPool: ReturnType<typeof createControlPool>): void {
  const adapter = app.getHttpAdapter().getInstance();
  adapter.post('/api/platform/ai/chat',(req:Parameters<typeof platformAIChat>[0],res:import('http').ServerResponse)=>{
    if(!authService||!process.env.WEB_ORIGIN){res.writeHead(503).end();req.resume();return;}
    void platformAIChat(req,res,authService,controlPool,process.env.WEB_ORIGIN);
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
  adapter.post('/api/platform/companies/:tenantId/:companyId/activate',
    (req:Parameters<typeof approveCompanyActivation>[0],res:import('http').ServerResponse)=>{
      if(!authService||!process.env.WEB_ORIGIN){req.resume();res.writeHead(503).end();return;}
      void approveCompanyActivation(req,res,authService,controlPool,process.env.WEB_ORIGIN);
    });
  adapter.get('/api/platform/companies/:tenantId/:companyId/activation-readiness',
    (req:Parameters<typeof activationReadiness>[0],res:import('http').ServerResponse)=>{
      if(!authService){res.writeHead(503).end();return;}
      void activationReadiness(req,res,authService,controlPool);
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
  adapter.get('/api/platform/contracts', (req: import('http').IncomingMessage,res: import('http').ServerResponse) => {
    if(!authService){res.writeHead(503).end();return;}
    void readCommercialContracts(req,res,authService,controlPool);
  });
  adapter.post('/api/platform/contracts', (req: import('http').IncomingMessage,res: import('http').ServerResponse) => {
    if(!authService||!process.env.WEB_ORIGIN){res.writeHead(503).end();req.resume();return;}
    void saveCommercialContract(req,res,authService,controlPool,process.env.WEB_ORIGIN);
  });
  adapter.get('/api/platform/plans', (req: import('http').IncomingMessage,res: import('http').ServerResponse) => {
    if (!authService) {res.writeHead(503).end();return;}
    void readCommercialPlans(req,res,authService,controlPool);
  });
  adapter.post('/api/platform/plans', (req: import('http').IncomingMessage,res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) {res.writeHead(503).end();req.resume();return;}
    void saveCommercialPlan(req,res,authService,controlPool,process.env.WEB_ORIGIN);
  });
  adapter.get('/api/platform/operations', (req: import('http').IncomingMessage,res: import('http').ServerResponse) => {
    if (!authService) {res.writeHead(503).end();return;}
    void platformOperations(req,res,authService,controlPool);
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
  adapter.post('/api/platform/skip-mfa', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void skipOptionalPlatformMfa(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.post('/api/platform/verify-mfa', (req: import('http').IncomingMessage, res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); return; }
    void verifyPlatformMfa(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.post('/api/platform/sessions/:sessionId/revoke', (req: Parameters<typeof revokePlatformSession>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) {res.writeHead(503).end();req.resume();return;}
    void revokePlatformSession(req,res,authService,controlPool,process.env.WEB_ORIGIN);
  });
}
