import type { FoodCompany } from './food-company-access.mjs';
export function foodContextKey(company: Pick<FoodCompany, 'tenantId' | 'id'>, branchId: string): string;
export function currentFoodData<T extends { context: string }>(data: T | null, context: string, loading: boolean): T | null;
export function foodBranchSelection(current: string, branches: Array<{ id: string }>): { selected: string; changed: boolean };
export function foodRequestPayload(context: string, payload: unknown): string;
