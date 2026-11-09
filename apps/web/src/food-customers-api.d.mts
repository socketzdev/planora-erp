export class FoodCustomersError extends Error { constructor(status: number, code?: string); status: number; code: string; }
export type FoodCustomer = { id: string; name: string; phone: string; notes: string };
export type FoodCustomerInput = Omit<FoodCustomer, 'id'>;
export function validateCustomerInput(input: { name?: unknown; phone?: unknown; notes?: unknown }): FoodCustomerInput | null;
export function getFoodCustomers(fetcher: typeof fetch, company: import('./food-company-access.mjs').FoodCompany, branchId: string, signal?: AbortSignal): Promise<{ customers: FoodCustomer[]; canManage: boolean }>;
export function createFoodCustomer(fetcher: typeof fetch, company: import('./food-company-access.mjs').FoodCompany, branchId: string, input: FoodCustomerInput, key: string): Promise<{ customer: FoodCustomer; replayed: boolean }>;
export function updateFoodCustomer(fetcher: typeof fetch, company: import('./food-company-access.mjs').FoodCompany, branchId: string, id: string, input: FoodCustomerInput): Promise<FoodCustomer>;
