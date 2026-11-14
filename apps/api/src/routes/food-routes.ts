import {listDeliveries,createDelivery,transitionDelivery,receiveDelivery} from '../food/delivery';
import {readPublicFoodMenu,managePublicFoodMenu} from '../food/public-menu';
import {seedFoodOnboardingTables} from '../food/onboarding';
import {manageFoodPrintDevice,nextFoodDeviceJob,writeFoodDeviceJob} from '../food/print-device';
import type { INestApplication } from '@nestjs/common';
import { createAuth } from '../auth/auth';
import { planoraFoodAI } from '../ai/food';
import {planFoodAgent,executeFoodAgent,foodAgentAuditHistory} from '../ai/agent-food';
import {listFoodAgentWorkflows,setFoodAgentWorkflow} from '../ai/agent-workflows';
import { listFoodPrintJobs, confirmFoodPrintJob } from '../food/print-jobs';
import {claimFoodPrintDispatch,reportFoodPrintDispatch} from '../food/print-dispatch';
import { createFoodTable, listFoodTables, foodSummary } from '../food/tables';
import { foodWorkspaceAccess } from '../food/workspace';
import {listFoodStaff,assignFoodStaff} from '../food/staff';
import { createFoodProduct, updateFoodProduct, listFoodProducts } from '../food/products';
import { foodFinance, foodReport, listFoodOrders } from '../food/reports';
import { createFoodCustomer, listFoodCustomers, updateFoodCustomer } from '../food/customers';
import { adjustFoodStock, createFoodStockItem, listFoodStock } from '../food/stock';
import {getFoodRecipe,replaceFoodRecipe} from '../food/recipes';
import {listCashShifts,openCashShift,moveCashShift,closeCashShift} from '../food/cash-shifts';
import {getPartialReceipts,recordPartialReceipt,reversePartialReceipt} from '../food/partial-receipts';
import {listReservations,createReservation,rescheduleReservation,transitionReservation} from '../food/reservations';
import {foodEventsSse} from '../food/realtime-events';
import { getFoodConfig, setFoodConfig } from '../food/config';
import { linkSessionCustomer } from '../food/session-customer';
import { createPosSale, listPosSales } from '../food/pos';
import { getFoodSession, openFoodSession, addSessionItem, updateSessionItem, removeSessionItem, sendSessionItems, advanceSessionItem, requestSessionBill, setSessionFeeWaiver, closeFoodSession, closeFoodSessionSplit, closeFoodSessionByItems, transferFoodSession, listKitchen } from '../food/sessions';

/** Registra os endpoints do Food sem alterar o contrato HTTP. */
export function registerFoodRoutes(app: INestApplication, authService: ReturnType<typeof createAuth>): void {
  const adapter = app.getHttpAdapter().getInstance();
  adapter.get('/api/print-agent/jobs/next',(req:Parameters<typeof nextFoodDeviceJob>[0],res:import('http').ServerResponse)=>{
    if(!authService){res.writeHead(503).end();return;}
    void nextFoodDeviceJob(req,res,authService);
  });
  adapter.post('/api/print-agent/jobs/:jobId/:operation',(req:Parameters<typeof writeFoodDeviceJob>[0],res:import('http').ServerResponse)=>{
    if(!authService){res.writeHead(503).end();req.resume();return;}
    void writeFoodDeviceJob(req,res,authService);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/print-device',(req:Parameters<typeof manageFoodPrintDevice>[0],res:import('http').ServerResponse)=>{
    if(!authService){res.writeHead(503).end();return;}
    void manageFoodPrintDevice(req,res,authService,process.env.WEB_ORIGIN??'');
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/print-device',(req:Parameters<typeof manageFoodPrintDevice>[0],res:import('http').ServerResponse)=>{
    if(!authService||!process.env.WEB_ORIGIN){res.writeHead(503).end();req.resume();return;}
    void manageFoodPrintDevice(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.get('/api/public/food-menu/:publicId',(req:Parameters<typeof readPublicFoodMenu>[0],res:import('http').ServerResponse)=>{
    if(!authService){res.writeHead(503).end();return;}
    void readPublicFoodMenu(req,res,authService);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/public-menu',(req:Parameters<typeof managePublicFoodMenu>[0],res:import('http').ServerResponse)=>{
    if(!authService){res.writeHead(503).end();return;}
    void managePublicFoodMenu(req,res,authService,process.env.WEB_ORIGIN??'');
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/public-menu',(req:Parameters<typeof managePublicFoodMenu>[0],res:import('http').ServerResponse)=>{
    if(!authService||!process.env.WEB_ORIGIN){res.writeHead(503).end();req.resume();return;}
    void managePublicFoodMenu(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/onboarding/tables',(req:Parameters<typeof seedFoodOnboardingTables>[0],res:import('http').ServerResponse)=>{
    if(!authService||!process.env.WEB_ORIGIN){res.writeHead(503).end();req.resume();return;}
    void seedFoodOnboardingTables(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/staff', (req: Parameters<typeof listFoodStaff>[0], res: import('http').ServerResponse)=>{
    if(!authService){res.writeHead(503).end();return;}
    void listFoodStaff(req,res,authService);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/staff', (req: Parameters<typeof assignFoodStaff>[0], res: import('http').ServerResponse)=>{
    if(!authService||!process.env.WEB_ORIGIN){res.writeHead(503).end();req.resume();return;}
    void assignFoodStaff(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/events', (req: Parameters<typeof foodEventsSse>[0],res:import('http').ServerResponse)=>{
    if(!authService){res.writeHead(503).end();return;}
    void foodEventsSse(req,res,authService);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/print-jobs', (req: Parameters<typeof listFoodPrintJobs>[0], res: import('http').ServerResponse) => {
    if(!authService){res.writeHead(503).end();return;}
    void listFoodPrintJobs(req,res,authService);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/print-jobs/:jobId/dispatch', (req: Parameters<typeof claimFoodPrintDispatch>[0],res:import('http').ServerResponse)=>{
    if(!authService||!process.env.WEB_ORIGIN){res.writeHead(503).end();req.resume();return;}
    void claimFoodPrintDispatch(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/print-jobs/:jobId/report', (req: Parameters<typeof reportFoodPrintDispatch>[0],res:import('http').ServerResponse)=>{
    if(!authService||!process.env.WEB_ORIGIN){res.writeHead(503).end();req.resume();return;}
    void reportFoodPrintDispatch(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/print-jobs/:jobId/confirm', (req: Parameters<typeof confirmFoodPrintJob>[0], res: import('http').ServerResponse) => {
    if(!authService||!process.env.WEB_ORIGIN){res.writeHead(503).end();req.resume();return;}
    void confirmFoodPrintJob(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/ai/workflows',(req:Parameters<typeof listFoodAgentWorkflows>[0],res:import('http').ServerResponse)=>{
    if(!authService){res.writeHead(503).end();return;}
    void listFoodAgentWorkflows(req,res,authService);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/ai/workflows',(req:Parameters<typeof setFoodAgentWorkflow>[0],res:import('http').ServerResponse)=>{
    if(!authService||!process.env.WEB_ORIGIN){res.writeHead(503).end();req.resume();return;}
    void setFoodAgentWorkflow(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/ai/agent/audit', (req: Parameters<typeof foodAgentAuditHistory>[0],res:import('http').ServerResponse)=>{
    if(!authService){res.writeHead(503).end();return;}
    void foodAgentAuditHistory(req,res,authService);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/ai/agent/plan', (req:Parameters<typeof planFoodAgent>[0],res:import('http').ServerResponse)=>{
    if(!authService||!process.env.WEB_ORIGIN){res.writeHead(503).end();req.resume();return;}
    void planFoodAgent(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/ai/agent/execute', (req:Parameters<typeof executeFoodAgent>[0],res:import('http').ServerResponse)=>{
    if(!authService||!process.env.WEB_ORIGIN){res.writeHead(503).end();req.resume();return;}
    void executeFoodAgent(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/ai/chat', (req: Parameters<typeof planoraFoodAI>[0], res: import('http').ServerResponse) => {
    if(!authService||!process.env.WEB_ORIGIN){res.writeHead(503).end();req.resume();return;}
    void planoraFoodAI(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/food/workspace', (req: Parameters<typeof foodWorkspaceAccess>[0], res: import('http').ServerResponse) => {
    if(!authService){res.writeHead(503).end();return;}
    void foodWorkspaceAccess(req,res,authService);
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
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/products/:productId/recipe', (req: Parameters<typeof getFoodRecipe>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void getFoodRecipe(req,res,authService);
  });
  adapter.put('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/products/:productId/recipe', (req: Parameters<typeof replaceFoodRecipe>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void replaceFoodRecipe(req,res,authService,process.env.WEB_ORIGIN);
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
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/deliveries', (req: Parameters<typeof listDeliveries>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void listDeliveries(req,res,authService);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/deliveries', (req: Parameters<typeof createDelivery>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void createDelivery(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/deliveries/:orderId/transition', (req: Parameters<typeof transitionDelivery>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void transitionDelivery(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/deliveries/:orderId/receive', (req: Parameters<typeof receiveDelivery>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void receiveDelivery(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/reservations', (req: Parameters<typeof listReservations>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end();return; }
    void listReservations(req,res,authService);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/reservations', (req: Parameters<typeof createReservation>[0], res: import('http').ServerResponse) => {
    if (!authService||!process.env.WEB_ORIGIN) { res.writeHead(503).end();req.resume();return; }
    void createReservation(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/reservations/:reservationId/reschedule', (req: Parameters<typeof rescheduleReservation>[0], res: import('http').ServerResponse) => {
    if (!authService||!process.env.WEB_ORIGIN) { res.writeHead(503).end();req.resume();return; }
    void rescheduleReservation(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/reservations/:reservationId/transition', (req: Parameters<typeof transitionReservation>[0], res: import('http').ServerResponse) => {
    if (!authService||!process.env.WEB_ORIGIN) { res.writeHead(503).end();req.resume();return; }
    void transitionReservation(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/cash-shifts', (req: Parameters<typeof listCashShifts>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end();return; }
    void listCashShifts(req,res,authService);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/cash-shifts', (req: Parameters<typeof openCashShift>[0], res: import('http').ServerResponse) => {
    if (!authService||!process.env.WEB_ORIGIN) { res.writeHead(503).end();req.resume();return; }
    void openCashShift(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/cash-shifts/:shiftId/movements', (req: Parameters<typeof moveCashShift>[0], res: import('http').ServerResponse) => {
    if (!authService||!process.env.WEB_ORIGIN) { res.writeHead(503).end();req.resume();return; }
    void moveCashShift(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/cash-shifts/:shiftId/close', (req: Parameters<typeof closeCashShift>[0], res: import('http').ServerResponse) => {
    if (!authService||!process.env.WEB_ORIGIN) { res.writeHead(503).end();req.resume();return; }
    void closeCashShift(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/pos/sales', (req: Parameters<typeof listPosSales>[0], res: import('http').ServerResponse) => {
    if (!authService) { res.writeHead(503).end(); return; }
    void listPosSales(req,res,authService);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/pos/sales', (req: Parameters<typeof createPosSale>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void createPosSale(req,res,authService,process.env.WEB_ORIGIN);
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
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session/customer', (req: Parameters<typeof linkSessionCustomer>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void linkSessionCustomer(req,res,authService,process.env.WEB_ORIGIN);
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
  adapter.get('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session/partial-receipts', (req:Parameters<typeof getPartialReceipts>[0],res:import('http').ServerResponse)=>{
    if(!authService){res.writeHead(503).end();return;}
    void getPartialReceipts(req,res,authService);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session/partial-receipts', (req:Parameters<typeof recordPartialReceipt>[0],res:import('http').ServerResponse)=>{
    if(!authService||!process.env.WEB_ORIGIN){res.writeHead(503).end();req.resume();return;}
    void recordPartialReceipt(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session/partial-receipts/:receiptId/reverse', (req:Parameters<typeof reversePartialReceipt>[0],res:import('http').ServerResponse)=>{
    if(!authService||!process.env.WEB_ORIGIN){res.writeHead(503).end();req.resume();return;}
    void reversePartialReceipt(req,res,authService,process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session/close', (req: Parameters<typeof closeFoodSession>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void closeFoodSession(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session/close-split', (req: Parameters<typeof closeFoodSessionSplit>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void closeFoodSessionSplit(req, res, authService, process.env.WEB_ORIGIN);
  });
  adapter.post('/api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/tables/:tableId/session/close-items', (req: Parameters<typeof closeFoodSessionByItems>[0], res: import('http').ServerResponse) => {
    if (!authService || !process.env.WEB_ORIGIN) { res.writeHead(503).end(); req.resume(); return; }
    void closeFoodSessionByItems(req, res, authService, process.env.WEB_ORIGIN);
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
}
