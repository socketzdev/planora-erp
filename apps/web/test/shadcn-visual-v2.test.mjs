import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read = file => readFile(new URL('../src/'+file,import.meta.url),'utf8');

test('visual shadcn v2 é a última camada do Food e Superadmin',async()=>{
  const [food,platform]=await Promise.all([read('food-dashboard.css'),read('platform.css')]);
  assert.match(food, /@import '\.\/styles\/food\/shadcn-visual-v2\.css';\s*$/);
  assert.match(platform, /@import '\.\/styles\/platform\/shadcn-visual-v2\.css';\s*$/);
});
test('login tem visual shadcn v2 após todas as regras antigas',async()=>{
  const main=await read('main.tsx');
  const auth=await read('styles/shadcn-auth-v2.css');
  assert.ok(main.indexOf("import './styles/shadcn-auth-v2.css';")>main.indexOf("import './styles/hig-auth-2026.css';"));
  assert.match(auth,/\.auth-page :is\(\.auth-hero,\.verification-illustration\) \{ display: none; \}/);
  assert.match(auth,/\.auth-page\.login-page/);
  assert.match(auth,/background: var\(--primary\)/);
});
test('Food redesenhado usa superfícies brancas e Card real',async()=>{
  const [css,ui]=await Promise.all([read('styles/food/shadcn-visual-v2.css'),read('FoodDashboardUI.tsx')]);
  assert.match(css,/\.fd-app \.fd-metric:first-child:hover \{ background: #fff;/);
  assert.match(css,/grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(css,/\.fd-app > \.fd-sidebar/);
  assert.match(css,/\.fd-app \.fd-content/);
  assert.match(css,/\.fd-app :is\(\.fd-primary/);
  assert.match(ui,/import \{ Card \} from ["']@\/components\/ui\/card["']/);
  assert.match(ui,/<Card className="fd-metric">/);
});
test('Superadmin redesenhado usa indicadores Card e tokens shadcn',async()=>{
  const [css,overview]=await Promise.all([read('styles/platform/shadcn-visual-v2.css'),read('PlatformOverview.tsx')]);
  assert.match(css,/--p-accent: var\(--primary\)/);
  assert.match(css,/\.platform-layout \.overview-indicator:first-child/);
  assert.match(css,/\.platform-layout \.platform-main/);
  assert.match(overview,/<Card className="overview-indicator"/);
  assert.match(overview,/className="company-primary-button company-create-launch"[^\n]*variant="default"/);
});
