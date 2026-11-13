export class FoodInsightsError extends Error { constructor(status: number, code?: string); status: number; code: string; }
export type FoodOrderState = 'open' | 'awaiting_bill' | 'closed';
export type FoodOrder = {
  id: string; state: FoodOrderState; openedAt: string; closedAt: string | null; partySize: number | null;
  tableName: string; area: string; branchName: string; itemCents: number; serviceFeePercent: number | null;
  feeWaived: boolean; feeCents: number; totalCents: number; method: string | null;
};
export type FoodPayment = { id: string; createdAt: string; method: string; amountCents: number; feeCents: number; tableName: string; branchName: string; receivedBy: string; parts?: {method: string; amountCents: number}[] | null };
export type FoodMethodTotal = { method: string; amountCents: number; orders: number };
export function getFoodOrders(fetcher: typeof fetch, company: import('./food-company-access.mjs').FoodCompany, limit?: number, signal?: AbortSignal): Promise<FoodOrder[]>;
export function getFoodFinance(fetcher: typeof fetch, company: import('./food-company-access.mjs').FoodCompany, days?: number, signal?: AbortSignal): Promise<{ days: number; payments: FoodPayment[]; totals: { revenueCents: number; feeCents: number; orders: number; ticketCents: number }; methods: FoodMethodTotal[] }>;
export function getFoodReports(fetcher: typeof fetch, company: import('./food-company-access.mjs').FoodCompany, days?: number, signal?: AbortSignal): Promise<{ days: number; series: { date: string; revenueCents: number; orders: number }[]; methods: FoodMethodTotal[]; topProducts: { name: string; quantity: number; revenueCents: number }[]; totals: { revenueCents: number; orders: number; ticketCents: number } }>;
