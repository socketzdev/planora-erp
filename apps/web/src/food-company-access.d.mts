export type FoodCompany = { id: string; name: string; tenantId: string; tenantName: string };
export class FoodAccessError extends Error { readonly status: number; constructor(status: number); }
export function getFoodCompanies(fetcher: typeof fetch, signal: AbortSignal): Promise<FoodCompany[]>;
