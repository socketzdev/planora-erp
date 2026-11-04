import test from 'node:test';
import assert from 'node:assert/strict';
import { cartTotals, changeQuantity } from '../src/food-cart.mjs';

test('comanda de exemplo calcula subtotal e taxa em centavos', () => {
  const cart = [{ id: 'pizza', priceCents: 6990, quantity: 1 }, { id: 'batata', priceCents: 2990, quantity: 1 }];
  assert.deepEqual(cartTotals(cart, true), { subtotal: 9980, service: 998, total: 10978 });
  assert.deepEqual(cartTotals(cart, false), { subtotal: 9980, service: 0, total: 9980 });
});

test('mudança de quantidade não altera o carrinho anterior e remove itens zerados', () => {
  const item = { id: 'pizza', priceCents: 6990, quantity: 1 };
  const original = [item];
  assert.deepEqual(changeQuantity(original, item, 1), [{ ...item, quantity: 2 }]);
  assert.deepEqual(original, [item]);
  assert.deepEqual(changeQuantity(original, item, -1), []);
  assert.deepEqual(changeQuantity([], item, -1), []);
});

test('desconto de exemplo é aplicado antes da taxa, sem frações de centavo', () => {
  const cart = [{ id: 'pizza', priceCents: 6990, quantity: 1 }, { id: 'batata', priceCents: 2990, quantity: 1 }];
  assert.deepEqual(cartTotals(cart, true, 10), { subtotal: 9980, service: 898, total: 9880 });
  assert.deepEqual(cartTotals(cart, false, 10), { subtotal: 9980, service: 0, total: 8982 });
});
