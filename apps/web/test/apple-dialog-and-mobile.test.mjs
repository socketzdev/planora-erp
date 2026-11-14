import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = file => readFile(new URL('../src/' + file, import.meta.url), 'utf8');

test('table sheet keeps a label and keyboard focus throughout nested service flows', async () => {
  const source = await read('FoodMesasPage.tsx');
  assert.match(source, /flow !== null \|\| !selectedFresh/);
  assert.match(source, /id="fd-table-detail-title" className="fd-sr"/);
  assert.match(source, /closeDetail\.current\?\.focus\(\)/);
  assert.match(source, /controls\.some\(control => control\.contains\(document\.activeElement\)\)/);
  assert.match(source, /textarea:not\(:disabled\)/);
});

test('removed tables automatically dismiss stale sheets and preserve flow cleanup', async () => {
  const source = await read('FoodMesasPage.tsx');
  assert.match(source, /if \(currentData && selected && !currentData\.tables\.some\([\s\S]*?\)\) \{\s*closeDetails\(\);\s*setSelected\(null\);/);
  assert.match(source, /if \(showDetail && !selected\) closeDetails\(\)/);
  assert.match(source, /setShowDetail\(false\);\s*setFlow\(null\);/);
});

test('Superadmin global search does not steal keyboard shortcuts from active dialogs', async () => {
  const source = await read('PlatformShell.tsx');
  assert.match(source, /event\.key\.toLowerCase\(\) === 'k' && !document\.querySelector\('\[role="dialog"\]'\)/);
});

test('Apple White surfaces remain white and touch targets are accessible on mobile', async () => {
  const [food,platform] = await Promise.all([read('styles/food/hig-2026.css'),read('styles/platform/hig-2026.css')]);
  assert.match(food, /\.fd-app \.fd-mobile-areas,[\s\S]*?background: #ffffff;/);
  assert.match(food, /\.fd-app \.fd-mobile-tools button,[\s\S]*?min-width: 44px;[\s\S]*?min-height: 44px;/);
  assert.match(platform, /\[data-theme="light"\] \.company-quick-product,[\s\S]*?background: #ffffff;/);
  assert.match(platform, /\[data-theme="light"\] \.company-steps li\.is-current \{[\s\S]*?box-shadow: inset 3px 0 0 var\(--p-accent\);/);
  assert.match(platform, /\.company-quick-close \{\s*min-width: 44px;\s*min-height: 44px;/);
});
