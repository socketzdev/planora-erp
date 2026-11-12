import type { FoodCompany } from './food-company-access.mjs';
import type { FoodSessionState } from './food-session-api.mjs';
export type FoodTableState = 'free' | 'occupied' | 'awaiting_bill' | 'cleaning' | 'blocked';
export type FoodTableSessionSummary = { id: string; state: FoodSessionState; openedAt: string; partySize: number | null; items: number; itemCents: number; feeCents: number; totalCents: number };
export type FoodTable = { id: string; name: string; area: string; capacity: number | null; status: FoodTableState; session: FoodTableSessionSummary | null };
export type FoodTableInput = Omit<FoodTable, 'id' | 'status' | 'session'>;
export type FoodBranch = { id: string; name: string };
export class FoodTablesError extends Error { readonly status: number; readonly code: string; constructor(status: number, code?: string); }
export const tableStates: Set<FoodTableState>;
export function getFoodBranches(fetcher: typeof fetch, company: Pick<FoodCompany, 'tenantId' | 'id'>, signal: AbortSignal): Promise<FoodBranch[]>;
export function getFoodTables(fetcher: typeof fetch, company: Pick<FoodCompany, 'tenantId' | 'id'>, branchId: string, signal: AbortSignal): Promise<{ tables: FoodTable[]; canManage: boolean; canServe:boolean }>;
export type FoodSummary = { tables: number; occupied: number; awaitingBill: number; free: number; cleaning: number; blocked: number; todayRevenueCents: number; todayOrders: number; todayTicketCents: number };
export function getFoodSummary(fetcher: typeof fetch, company: Pick<FoodCompany, 'tenantId' | 'id'>, signal: AbortSignal): Promise<FoodSummary>;
export function createFoodTable(fetcher: typeof fetch, company: Pick<FoodCompany, 'tenantId' | 'id'>, branchId: string, table: FoodTableInput, key: string): Promise<{ table: FoodTable; replayed: boolean }>;
