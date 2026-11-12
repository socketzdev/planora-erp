import type { FoodCompany } from './food-company-access.mjs';
export type FoodPosMethod = 'cash' | 'pix' | 'card_credit' | 'card_debit' | 'meal_voucher';
export type FoodPosLine = { productId: string; quantity: number };
export type FoodPosItem = FoodPosLine & { name: string; unitPriceCents: number };
export type FoodPosSale = { id: string; createdAt: string; method: FoodPosMethod; amountCents: number; items: FoodPosItem[] };
export class FoodPosError extends Error { readonly status: number; readonly code: string; constructor(status: number, code?: string); }
export function validatePosCart(items: FoodPosLine[], method: FoodPosMethod): FoodPosLine[] | null;
export function createFoodPosSale(fetcher: typeof fetch, company: Pick<FoodCompany,'tenantId'|'id'>, branchId: string, items: FoodPosLine[], method: FoodPosMethod, key: string): Promise<{sale: FoodPosSale; replayed: boolean}>;
export function getFoodPosSales(fetcher: typeof fetch, company: Pick<FoodCompany,'tenantId'|'id'>, branchId: string, signal?: AbortSignal, limit?: number): Promise<{sales:FoodPosSale[];canSell:boolean}>;
