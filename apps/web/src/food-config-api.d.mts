export class FoodConfigError extends Error { constructor(status: number, code?: string); status: number; code: string; }
export function validServiceFee(value: unknown): boolean;
export function getFoodConfig(fetcher: typeof fetch, company: import('./food-company-access.mjs').FoodCompany, branchId: string, signal?: AbortSignal): Promise<{ serviceFeePercent: number; canManage: boolean }>;
export function setFoodServiceFee(fetcher: typeof fetch, company: import('./food-company-access.mjs').FoodCompany, branchId: string, serviceFeePercent: number): Promise<{ serviceFeePercent: number }>;
