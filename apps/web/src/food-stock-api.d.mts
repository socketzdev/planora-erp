export class FoodStockError extends Error { constructor(status: number, code?: string); status: number; code: string; }
export type FoodStockUnit = 'un' | 'kg' | 'g' | 'l' | 'ml';
export type FoodStockItem = { id: string; name: string; unit: FoodStockUnit; quantity: number; minQuantity: number };
export type FoodStockInput = { name: string; unit: FoodStockUnit; quantity: number; minQuantity: number };
export function parseStockQuantity(text: string): number | null;
export function validateStockInput(input: { name?: unknown; unit?: unknown; quantity?: unknown; minQuantity?: unknown }): FoodStockInput | null;
export function getFoodStock(fetcher: typeof fetch, company: import('./food-company-access.mjs').FoodCompany, branchId: string, signal?: AbortSignal): Promise<{ items: FoodStockItem[]; canManage: boolean }>;
export function createFoodStockItem(fetcher: typeof fetch, company: import('./food-company-access.mjs').FoodCompany, branchId: string, input: FoodStockInput, key: string): Promise<{ item: FoodStockItem; replayed: boolean }>;
export function adjustFoodStock(fetcher: typeof fetch, company: import('./food-company-access.mjs').FoodCompany, branchId: string, id: string, delta: number, reason: 'compra' | 'consumo' | 'perda' | 'ajuste', note: string, key: string): Promise<FoodStockItem>;
