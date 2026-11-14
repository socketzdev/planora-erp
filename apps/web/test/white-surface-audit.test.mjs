import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = file => readFile(new URL('../src/' + file, import.meta.url), 'utf8');

test('white surface audit is loaded after the workspace styles', async () => {
  const [platform, food] = await Promise.all([read('platform.css'), read('food-dashboard.css')]);
  assert.ok(platform.lastIndexOf("platform/white-surfaces.css") > platform.indexOf("platform/hig-2026.css"));
  assert.ok(food.lastIndexOf("food/white-surfaces.css") > food.indexOf("food/hig-2026.css"));
});

test('operations and pricing panels stay white without overriding dark mode', async () => {
  const css = await read('styles/platform/white-surfaces.css');
  assert.match(css, /\[data-theme="light"\]/);
  assert.match(css, /\.platform-ops-metric:first-child/);
  assert.match(css, /\.platform-plans-stat:first-child/);
  assert.match(css, /background: #ffffff;/);
  assert.match(css, /min-height: 44px;/);
});

test('Food reservations, cash and delivery use white backgrounds on mobile', async () => {
  const css = await read('styles/food/white-surfaces.css');
  for (const selector of ['.fd-reservation-form', '.fd-reservation-confirm', '.fd-cash-stats', '.fd-cash-confirm', '.fd-delivery-confirm', '.fd-delivery-order']) {
    assert.ok(css.includes(selector), selector + ' is missing from the white-surface pass');
  }
  assert.match(css, /background: #ffffff;/);
  assert.match(css, /min-height: 48px;/);
  assert.match(css, /font-size: 16px;/);
});
