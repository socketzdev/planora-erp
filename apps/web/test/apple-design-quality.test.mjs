import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const source=fileURLToPath(new URL('../src/',import.meta.url));
const css=async file=>readFile(join(source,file),'utf8');
const code=async file=>readFile(join(source,file),'utf8');

async function allCss(root){
  const entries=await readdir(root,{withFileTypes:true});
  const result=[];
  for(const item of entries){
    const absolute=join(root,item.name);
    if(item.isDirectory())result.push(...await allCss(absolute));
    else if(item.name.endsWith('.css'))result.push(absolute);
  }
  return result;
}

test('Food visual tokens remain scoped; opening Food never overrides platform or login theme root',async()=>{
  for(const path of ['styles/food/app-shell.css','styles/food/apple-food.css']){
    const stylesheet=await css(path);
    assert.doesNotMatch(stylesheet,/(^|\n)\s*:root\s*\{/m,path+' exposes global Food variables');
    assert.match(stylesheet,/\.fd-app,\s*\n\.fd-access\s*\{/,
      path+' must support both the Food workspace and the standalone access screen');
  }
});

test('all 36 frontend stylesheets avoid expensive backdrop blur above 12px',async()=>{
  const paths=await allCss(source);
  assert.ok(paths.length>=36,'unexpectedly missing frontend stylesheet modules');
  for(const path of paths){
    const stylesheet=await readFile(path,'utf8');
    for(const match of stylesheet.matchAll(/blur\((\d+(?:\.\d+)?)px\)/g)){
      assert.ok(Number(match[1])<=12, 'oversized glass blur in '+path+': '+match[1]+'px');
    }
  }
});

test('both workspaces provide keyboard main-content skip links and accessible landmarks',async()=>{
  const food=await code('FoodDashboard.tsx');
  const platform=await code('PlatformShell.tsx');
  assert.match(food,/href="#food-content-main"/);
  assert.match(food,/<main id="food-content-main" tabIndex=\{-1\}/);
  assert.match(platform,/href="#platform-content-main"/);
  assert.match(platform,/<main id="platform-content-main" tabIndex=\{-1\}/);
  assert.match(platform,/inert=\{mobileOpen \? true : undefined\}/);
  // Radix Sheet owns focus trapping and Escape behavior instead of manual Tab handling.
  const sheet=await code('components/ui/sheet.tsx');
  assert.match(platform,/<Sheet open=\{mobileOpen\} onOpenChange=\{setMobileOpen\}>/);
  assert.match(platform,/onCloseAutoFocus=\{event=>/);
  assert.match(sheet,/SheetPrimitive\.Content/);
  assert.doesNotMatch(platform,/querySelectorAll<HTMLElement>\('a\[href\],button:not\(:disabled\)'\)/);
});

test('waiter section highlight follows state and touch-friendly controls stay at least 44px',async()=>{
  const food=await code('FoodDashboard.tsx');
  const apple=await css('styles/food/apple-food.css');
  const foundation=await css('styles/apple-foundation.css');
  assert.match(food,/className=\{activeSection==='tables'\?'is-active':''\}/);
  assert.match(apple,/\.fd-mobile-areas button\{border-radius:999px;min-height:44px\}/);
  assert.match(foundation,/@media \(pointer: coarse\)/);
  assert.match(foundation,/min-width: 44px;\s*min-height: 44px;/);
  assert.match(foundation,/@media \(prefers-reduced-motion: reduce\)/);
});
