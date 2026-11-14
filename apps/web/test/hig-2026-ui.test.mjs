import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const src=new URL('../src/',import.meta.url);
async function read(path){return readFile(new URL(path,src),'utf8');}

test('the full HIG refresh is actually loaded after Food, Platform and auth foundations',async()=>{
  const [food,platform,app]=await Promise.all([
    read('food-dashboard.css'),read('platform.css'),read('main.tsx')
  ]);
  assert.match(food,/@import '\.\/styles\/food\/hig-2026\.css';/);
  assert.ok(food.lastIndexOf('hig-2026.css')>food.indexOf('apple-waiter-mobile.css'));
  assert.match(platform,/@import '\.\/styles\/platform\/hig-2026\.css';/);
  assert.ok(platform.lastIndexOf('hig-2026.css')>platform.indexOf('apple-company-quick.css'));
  assert.match(app,/import '\.\/styles\/hig-auth-2026\.css';/);
  assert.ok(app.indexOf('hig-auth-2026.css')>app.indexOf('apple-foundation.css'));
});

test('product accent is green with brand-safe contrast and scoped to workspaces',async()=>{
  const [food,platform,auth]=await Promise.all([
    read('styles/food/hig-2026.css'),
    read('styles/platform/hig-2026.css'),
    read('styles/hig-auth-2026.css')
  ]);
  assert.match(food,/--hig-brand:\s*#77bf65/);
  assert.match(food,/--hig-brand-bright:\s*#a7df91/);
  assert.match(food,/\.fd-app,\s*\n\.fd-access\s*\{/);
  assert.doesNotMatch(food,/(^|\n)\s*:root\s*\{/);
  assert.match(platform,/--p-accent:\s*#77bf65/);
  assert.match(platform,/\.platform-layout\[data-theme="dark"\]/);
  assert.match(auth,/background:\s*#a7df91/);
  assert.match(auth,/color:\s*#183b1d/);
});

test('content uses solid surfaces and glass is limited to functional chrome',async()=>{
  const [food,platform,auth]=await Promise.all([
    read('styles/food/hig-2026.css'),
    read('styles/platform/hig-2026.css'),
    read('styles/hig-auth-2026.css')
  ]);
  for(const [name,stylesheet] of [['Food',food],['Platform',platform],['Auth',auth]]){
    const blurs=[...stylesheet.matchAll(/(?<!-webkit-)backdrop-filter:\s*blur\((\d+)px\)/g)]
      .map(x=>Number(x[1]));
    assert.ok(blurs.every(v=>v<=12),name+' has excessive blur: '+blurs);
    assert.match(stylesheet,/@media \(prefers-reduced-transparency: reduce\)/,
      name+' must respect reduced-transparency');
  }
  assert.match(food,/\.fd-app \.fd-table-detail\s*\{\s*background:\s*#fff/);
  assert.match(platform,/\.platform-layout \.platform-search-dialog\s*\{\s*background:\s*var\(--p-card\)/);
});

test('mobile navigation and sheets respect touch and safe-area insets',async()=>{
  const [food,platform,auth]=await Promise.all([
    read('styles/food/hig-2026.css'),
    read('styles/platform/hig-2026.css'),
    read('styles/hig-auth-2026.css')
  ]);
  assert.match(food,/\.fd-app \.fd-bottom-nav\s*\{/);
  assert.match(food,/bottom:\s*calc\(10px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(food,/\.fd-app\.fd-waiter-mode \.fd-bottom-nav/);
  assert.match(food,/grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(platform,/padding:\s*21px 19px calc\(28px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(platform,/\.platform-layout\[data-theme="dark"\]/);
  assert.match(auth,/:is\(input,select,textarea\)\s*\{\s*font-size:\s*16px/);
});

test('secondary controls stay neutral and interactive states are visible',async()=>{
  const food=await read('styles/food/hig-2026.css');
  const platform=await read('styles/platform/hig-2026.css');
  assert.match(food,/\.fd-secondary,\.fd-action-btn,\.fd-flow-back,\.fd-company-change/);
  assert.match(food,/\.fd-app :where\(button,a\):focus-visible/);
  assert.match(platform,/\.company-secondary-button,\.company-pagination button/);
  assert.match(platform,/\.platform-nav-current/);
  assert.match(platform,/@media \(prefers-contrast: more\)/);
});

function luminance(hex){
  const [r,g,b]=[1,3,5].map(index=>parseInt(hex.slice(index,index+2),16)/255)
    .map(component=>component<=.04045?component/12.92:((component+.055)/1.055)**2.4);
  return .2126*r+.7152*g+.0722*b;
}
function contrast(foreground,background){
  const a=luminance(foreground),b=luminance(background);
  return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
}
function token(css,name){
  const match=css.match(new RegExp('--'+name+':\\s*(#[0-9a-fA-F]{6})'));
  assert.ok(match,'missing explicit token: '+name);
  return match[1];
}
test('Apple-green actions and small labels meet WCAG AA contrast in light appearance',async()=>{
  const food=await read('styles/food/hig-2026.css');
  const platform=await read('styles/platform/hig-2026.css');
  const samples=[
    ['Food title',token(food,'hig-ink'),token(food,'hig-canvas')],
    ['Food secondary',token(food,'hig-secondary'),'#ffffff'],
    ['Food tertiary',token(food,'hig-tertiary'),token(food,'hig-canvas')],
    ['Superadmin secondary',token(platform,'p-soft'),token(platform,'p-bg')],
    ['Superadmin green button',token(platform,'p-accent-contrast'),token(platform,'p-accent')],
    ['Food green button','#15351b',token(food,'hig-brand')],
    ['Auth green button','#183b1d','#a7df91']
  ];
  for(const [label,foreground,background] of samples){
    assert.ok(contrast(foreground,background)>=4.5,
      label+' contrast below WCAG AA 4.5:1: '+contrast(foreground,background).toFixed(2));
  }
});
