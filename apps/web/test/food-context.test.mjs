import test from 'node:test';
import assert from 'node:assert/strict';
import { currentFoodData, foodBranchSelection, foodContextKey, foodRequestPayload } from '../src/food-context.mjs';

test('dados e permissões de uma unidade nunca são reutilizados em outra ou durante a atualização', () => {
  const company = { tenantId: 'tenant-a', id: 'company-a' };
  const first = foodContextKey(company, 'branch-a'), second = foodContextKey(company, 'branch-b');
  const data = { context: first, canManage: true, products: [{ id: 'one' }] };
  assert.equal(currentFoodData(data, first, false), data);
  assert.equal(currentFoodData(data, first, true), null);
  assert.equal(currentFoodData(data, second, false), null);
  assert.equal(currentFoodData(data, foodContextKey({ tenantId: 'tenant-b', id: 'company-a' }, 'branch-a'), false), null);
});

test('tentativas iguais em unidades diferentes não compartilham a mesma identidade', () => {
  const company = { tenantId: 'tenant-a', id: 'company-a' }, payload = { name: 'Mesa 01' };
  assert.notEqual(foodRequestPayload(foodContextKey(company, 'branch-a'), payload), foodRequestPayload(foodContextKey(company, 'branch-b'), payload));
});

test('perda do acesso à unidade exige troca de contexto antes de mostrar novos dados', () => {
  assert.deepEqual(foodBranchSelection('branch-a', [{ id: 'branch-b' }]), { selected: 'branch-b', changed: true });
  assert.deepEqual(foodBranchSelection('branch-a', []), { selected: '', changed: true });
  assert.deepEqual(foodBranchSelection('branch-a', [{ id: 'branch-a' }]), { selected: 'branch-a', changed: false });
});
