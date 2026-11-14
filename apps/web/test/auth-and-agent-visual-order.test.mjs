import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = file => readFile(new URL('../src/' + file, import.meta.url), 'utf8');

test('authentication uses a final visual layout layer without editing login logic', async () => {
  const [entry,css] = await Promise.all([read('main.tsx'),read('styles/auth-visual-order.css')]);
  assert.ok(entry.includes("import './styles/auth-visual-order.css';"));
  for (const component of ['.auth-shell','.hero-shell','.form-inner','.verification-code-cells',
    '.login-options','.single-card']) assert.ok(css.includes(component));
  assert.ok(css.includes('background: #ffffff;'));
  assert.ok(css.includes('font-size: 16px;'));
});

test('Food and Superadmin Agents share an organized, mobile-first conversation layout', async () => {
  const ai = await read('styles/food/planora-ai.css');
  for (const component of ['.pai-layout','.pai-chat','.pai-side','.pai-composer-wrap',
    '.pai-message','.pai-suggestions','.pai-agent-action']) assert.ok(ai.includes(component));
  assert.ok(ai.includes('max-width: min(90%,760px);'));
  assert.ok(ai.includes('grid-template-columns: 1fr;'));
  assert.ok(ai.includes('.platform-layout[data-theme="dark"] .pai'));
  assert.ok(ai.includes('min-height: 44px;'));
});
