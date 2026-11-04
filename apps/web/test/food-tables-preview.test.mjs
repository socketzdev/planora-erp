import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exampleTables, countTables, filterTables, advanceTable } from '../src/food-tables-preview.mjs';

test('a prévia conta estados e filtra mesas por número, situação e ambiente', () => {
  const summary = countTables(exampleTables);
  assert.equal(summary.total, exampleTables.length);
  assert.equal(summary.free + summary.occupied + summary.bill, summary.total);
  const found = filterTables(exampleTables, { query: '01', status: 'occupied', area: 'Salão' });
  assert.deepEqual(found.map(table => table.number), [1]);
  assert.equal(filterTables(exampleTables, { query: '01', status: 'free', area: 'Salão' }).length, 0);
});

test('alterações da prévia seguem a sequência e preservam a tabela original', () => {
  const free = exampleTables.find(table => table.status === 'free');
  const occupied = advanceTable(free);
  assert.equal(free.status, 'free');
  assert.equal(occupied.status, 'occupied');
  const bill = advanceTable(occupied);
  assert.equal(bill.status, 'bill');
  const released = advanceTable(bill);
  assert.equal(released.status, 'free');
  assert.equal(released.totalCents, 0);
});
