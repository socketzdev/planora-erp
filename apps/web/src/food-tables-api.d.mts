import type { FoodCompany } from './food-company-access.mjs';
export type FoodTable = { id: string; name: string; area: string; capacity: number | null };
export type FoodTableInput = Omit<FoodTable, 'id'>;
export type FoodBranch = { id: string; name: string };
export class FoodTablesError extends Error { readonly status: number; readonly code: string; constructor(status: number, code?: string); }
export function getFoodBranches(fetcher: typeof fetch, company: Pick<FoodCompany, 'tenantId' | 'id'>, signal: AbortSignal): Promise<FoodBranch[]>;
export function getFoodTables(fetcher: typeof fetch, company: Pick<FoodCompany, 'tenantId' | 'id'>, branchId: string, signal: AbortSignal): Promise<{ tables: FoodTable[]; canManage: boolean }>;
export function createFoodTable(fetcher: typeof fetch, company: Pick<FoodCompany, 'tenantId' | 'id'>, branchId: string, table: FoodTableInput, key: string): Promise<{ table: FoodTable; replayed: boolean }>;
