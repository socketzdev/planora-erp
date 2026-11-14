import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = file => readFile(new URL('../src/' + file, import.meta.url), 'utf8');

test('the Superadmin shows live companies and operations before not-yet-connected finance', async () => {
  const src = await read('PlatformOverview.tsx');
  const recent = src.indexOf('className="overview-panel overview-recent"');
  const attention = src.indexOf('className="overview-panel overview-attention"');
  const products = src.indexOf('className="overview-panel overview-products"');
  const finance = src.indexOf('className="overview-panel overview-finance"');
  assert.ok(recent !== -1 && attention > recent && products > attention && finance > products);
  assert.ok(src.indexOf('className="overview-primary-grid"') < recent);
  assert.ok(src.indexOf('className="overview-secondary-grid"') > attention);
  assert.equal((src.match(/<article className="overview-indicator"/g) ?? []).length, 1);
});

test('visual ordering is the final Superadmin style layer and preserves theme tokens', async () => {
  const [entry,css] = await Promise.all([read('platform.css'),read('styles/platform/visual-order.css')]);
  assert.ok(entry.trimEnd().endsWith("@import './styles/platform/visual-order.css';"));
  assert.ok(css.includes('background: var(--p-card);'));
  for (const selector of ['.overview-indicators','.overview-primary-grid','.company-directory-top',
    '.company-create-layout','.company-review','.platform-ops-metrics','.platform-plans-grid','.platform-contracts-grid']) {
    assert.ok(css.includes(selector),selector + ' missing');
  }
  for (const breakpoint of ['1190px','900px','700px','380px']) assert.ok(css.includes(breakpoint));
  assert.ok(css.includes('min-height: 44px;'));
});
