import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = file => readFile(new URL('../src/' + file, import.meta.url), 'utf8');

test('Food visual hierarchy labels the three logical groups without changing metrics', async () => {
  const view = await read('FoodOverviewPage.tsx');
  for (const label of ['Resumo de hoje','Últimos 7 dias','Detalhes da operação']) {
    assert.ok(view.includes('<h2>' + label + '</h2>'), label + ' missing');
  }
  assert.equal((view.match(/<FoodMetric /g) ?? []).length, 4);
  for (const component of ['fd-metric-grid','fd-overview-charts','fd-overview-bottom']) {
    assert.ok(view.includes('className="' + component + '"'), component + ' missing');
  }
});

test('Food layout uses a predictable responsive grid with all key workflows', async () => {
  const [entry,css] = await Promise.all([read('food-dashboard.css'),read('styles/food/visual-order.css')]);
  assert.ok(entry.trimEnd().endsWith("@import './styles/food/visual-order.css';"));
  assert.ok(css.includes('max-width: 1450px;'));
  for (const scope of ['.fd-metric-grid','.fd-table-grid','.fd-overview-charts','.fd-overview-bottom',
    '.fd-pos-layout','.fd-delivery-grid','.fd-product-grid','.fd-reservation-grid','.fd-settings-row','.fd-method-grid']) {
    assert.ok(css.includes(scope),scope + ' missing');
  }
  for (const breakpoint of ['1180px','990px','700px','380px']) assert.ok(css.includes(breakpoint));
  assert.ok(css.includes('.fd-heading:has(+ .fd-mobile-screen) { display: none; }'));
  assert.ok(css.includes('background: #ffffff;'));
  assert.ok(css.includes('min-height: 44px;'));
});
