export function cartTotals(cart, includeService, discountPercent = 0) {
  const subtotal = cart.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);
  const discount = Math.round(subtotal * discountPercent / 100);
  const service = includeService ? Math.round((subtotal - discount) * 0.1) : 0;
  return { subtotal, service, total: subtotal - discount + service };
}

export function changeQuantity(cart, product, delta) {
  const existing = cart.find(item => item.id === product.id);
  if (!existing) return delta > 0 ? [...cart, { ...product, quantity: 1 }] : cart;
  return cart.flatMap(item => item.id !== product.id ? [item] : item.quantity + delta > 0 ? [{ ...item, quantity: item.quantity + delta }] : []);
}
