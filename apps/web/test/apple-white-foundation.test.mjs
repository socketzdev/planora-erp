import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = new URL('../src/', import.meta.url);
const read = path => readFile(new URL(path, src), 'utf8');

test('Apple White Edition keeps the light workspaces and primary cards white', async () => {
  const [food, platform, auth, oldFood, foundation] = await Promise.all([
    read('styles/food/hig-2026.css'),
    read('styles/platform/hig-2026.css'),
    read('styles/hig-auth-2026.css'),
    read('styles/food/apple-food.css'),
    read('styles/apple-foundation.css')
  ]);
  assert.match(food, /--hig-canvas:\s*#ffffff;/);
  assert.match(platform, /--p-bg:\s*#ffffff;/);
  assert.match(platform, /\.platform-layout\[data-theme="dark"\]/);
  assert.match(auth, /\.auth-page\s*\{[^}]*background:\s*#fff;/s);
  assert.match(oldFood, /\.fd-app\s*\{\s*background:\s*#ffffff;/);
  assert.match(foundation, /\.auth-page\s*\{\s*background:\s*#ffffff;/);
  assert.match(food, /\.fd-app \.fd-metric:first-child\s*\{\s*background:\s*var\(--hig-surface\);/);
  assert.match(platform, /\.platform-layout \.overview-indicator:first-child\s*\{\s*background:\s*var\(--p-card\);/);
});

test('mobile-native baseline preserves zoom, safe area, and immediate taps', async () => {
  const [html, foundation] = await Promise.all([read('../index.html'),read('styles/apple-foundation.css')]);
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /interactive-widget=resizes-content/);
  assert.match(html, /meta name="theme-color" content="#ffffff"/);
  assert.doesNotMatch(html, /user-scalable=no|maximum-scale=1/);
  assert.match(foundation, /touch-action:\s*manipulation/);
  assert.match(foundation, /-webkit-tap-highlight-color:\s*transparent/);
  assert.match(foundation, /-webkit-user-select:\s*none/);
  assert.match(foundation, /@media \(pointer: coarse\)/);
});

test('design skills are available locally with upstream license', async () => {
  const root = new URL('../../../.agents/skills/', import.meta.url);
  for (const name of ['apple-design','emil-design-eng','mobile-native']) {
    const content = await readFile(new URL(name+'/SKILL.md',root),'utf8');
    assert.match(content,/^---\nname: /);
  }
  assert.match(await readFile(new URL('LICENSE',root),'utf8'),/MIT License/);
});

test('Planora AI and print dialogs use white reading surfaces, with touch-safe inputs', async () => {
  const [ai,queue,qr] = await Promise.all([
    read('styles/food/planora-ai.css'),
    read('styles/food/ticket-and-waiter.css'),
    read('styles/food/public-menu.css')
  ]);
  assert.match(ai, /\.pai-hero\{[^}]*background:#ffffff;/);
  assert.match(ai, /\.pai-side-card\.is-security\{background:#fff\}/);
  assert.match(ai, /\.pai-hub-rail\{[^}]*background:#fff;/);
  assert.match(ai, /@media \(pointer: coarse\)\s*\{\s*\.pai :is\(input, select, textarea\) \{ font-size: 16px; \}/);
  assert.match(queue, /\.fd-print-queue\{[^}]*background:#fff/);
  assert.match(qr, /\.fd-qr-print-dialog\{background:#fff;/);
});
