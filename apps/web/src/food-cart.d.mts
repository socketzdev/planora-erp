export type CartItem = { id: string; priceCents: number; quantity: number };
export function cartTotals(cart: CartItem[], includeService: boolean, discountPercent?: number): { subtotal: number; service: number; total: number };
export function changeQuantity<T extends CartItem>(cart: T[], product: T, delta: number): T[];
