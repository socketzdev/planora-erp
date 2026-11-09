import type { FoodCompany } from './food-company-access.mjs';
export type FoodProduct = { id: string; name: string; description: string; category: string; priceCents: number };
export type FoodProductInput = Omit<FoodProduct, 'id'>;
export class FoodProductsError extends Error { readonly status: number; readonly code: string; constructor(status: number, code?: string); }
export function parseFoodPrice(value: string): number | null;
export function getFoodProducts(fetcher: typeof fetch, company: Pick<FoodCompany, 'tenantId' | 'id'>, branchId: string, signal: AbortSignal): Promise<{ products: FoodProduct[]; canManage: boolean }>;
export function createFoodProduct(fetcher: typeof fetch, company: Pick<FoodCompany, 'tenantId' | 'id'>, branchId: string, product: FoodProductInput, key: string): Promise<{ product: FoodProduct; replayed: boolean }>;
export function updateFoodProduct(fetcher: typeof fetch, company: import('./food-company-access.mjs').FoodCompany, branchId: string, id: string, product: FoodProductInput): Promise<FoodProduct>;
