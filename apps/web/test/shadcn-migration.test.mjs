import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const read = path => readFile(join(root, path), 'utf8');

test('preset b2plLkEjY mantém tokens principais em OKLCH', async () => {
  const [preset, global] = await Promise.all([read('styles/shadcn-preset.css'), read('global.css')]);
  assert.match(preset, /--background:\s*oklch\(1 0 0\)/);
  assert.match(preset, /--primary:\s*oklch\(0\.527 0\.154 150\.069\)/);
  assert.match(preset, /--radius:\s*0\.875rem/);
  assert.match(preset, /\.dark,\s*\.platform-layout\[data-theme="dark"\]/);
  assert.match(global, /@import "tailwindcss"/);
  assert.match(global, /--color-primary:\s*var\(--primary\)/);
});

test('os componentes shadcn são reais, locais e expõem os slots', async () => {
  for (const name of ['button', 'input', 'textarea', 'native-select', 'label', 'card', 'badge']) {
    const file = await read('components/ui/' + name + '.tsx');
    assert.match(file, /data-slot=|data-slot\s*:/, 'sem data-slot em ' + name);
  }
});

test('os controles shadcn aparecem nas rotas de autenticação, Food e Superadmin', async () => {
  for (const name of ['main', 'FoodMesasPage', 'PlatformCompanyCreate', 'PlatformShell']) {
    const code = await read(name + '.tsx');
    assert.match(code, /import\s*\{\s*Button\s*\}\s*from\s*["']@\/components\/ui\/button["']/, name + ' sem Button real');
    assert.match(code, /<Button\b/, name + ' ainda sem uso de Button');
  }
});

test('a migração não permite a antiga cor azul global substituir o accent neutro shadcn', async () => {
  const [legacy, foundation] = await Promise.all([read('style.css'), read('styles/apple-foundation.css')]);
  assert.doesNotMatch(legacy, /--accent:\s*#0071e3/);
  assert.doesNotMatch(foundation, /--accent:\s*var\(--planora-green\)/);
  assert.match(legacy, /--planora-legacy-accent/);
});

test('a cobertura do shadcn inclui múltiplos módulos, não somente login', async () => {
  const files = (await readdir(root)).filter(x => x.endsWith('.tsx'));
  let shadcnFiles = 0;
  for (const file of files) {
    const source = await read(file);
    if (source.includes('@/components/ui/')) shadcnFiles++;
  }
  assert.ok(shadcnFiles >= 50, 'migração encolheu para apenas ' + shadcnFiles + ' módulos');
});