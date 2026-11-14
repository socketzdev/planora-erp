import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const src=path=>readFileSync(new URL('../src/'+path,import.meta.url),'utf8');

test('Planora Agent opens as a reusable right-side drawer across both workspaces',()=>{
  const food=src('FoodDashboard.tsx');
  const platform=src('PlatformShell.tsx');
  const styles=src('styles/food/agent-drawer.css');
  assert.match(food,/className="fd-agent-trigger" onClick=\{openAgent\}/);
  assert.match(food,/<FoodAIPage company=\{company\} compact\/>/);
  assert.match(platform,/className="platform-icon-button platform-agent-trigger"/);
  assert.match(platform,/<PlatformAIPage onAccessChange=\{onAccessChange\} compact\/>/);
  for(const page of [food,platform]){
    assert.match(page,/aria-haspopup="dialog"/);
    assert.match(page,/role="dialog"/);
    assert.match(page,/aiInitialized/);
    assert.match(page,/aiDialogRef\.current\?\.focus\(\)/);
    assert.match(page,/event\.key==='Escape'/);
    assert.match(page,/inert=\{!aiOpen\?true:undefined\}/);
  }
  assert.match(styles,/\.fd-agent-dialog\{/);
  assert.match(styles,/\.pai\.is-compact/);
  assert.match(styles,/@media \(prefers-reduced-motion:reduce\)/);
});

test('Food periodic role validation keeps mounted UI for the same company scope',()=>{
  const food=src('FoodDashboard.tsx');
  assert.match(food,/if\(validatedScope!==roleScope\)\{\s*setMode\('loading'\);\s*setValidatedScope\(''\)/);
  const recheck=food.slice(food.indexOf('const recheck=()=>'),food.indexOf('const timer=window.setInterval'));
  assert.match(recheck,/setRoleRevision\(value=>value\+1\)/);
  assert.doesNotMatch(recheck,/setMode\('loading'\)|setValidatedScope\(''\)/);
  assert.doesNotMatch(food,/activeSection === 'ai'\s*\?\s*<FoodAIPage/);
  assert.doesNotMatch(food,/label: 'Planora AI', path: 'inteligencia'/);
});

test('Agent remains real and permissioned, without fake frontend execution',()=>{
  const foodAI=src('FoodAIPage.tsx');
  const platformAI=src('PlatformAIPage.tsx');
  const platformNav=src('PlatformNavigation.tsx');
  assert.match(foodAI,/FoodAgentActionCard/);
  assert.match(foodAI,/executeFoodAgent/);
  assert.match(foodAI,/className="pai-context-disclosure"/);
  assert.match(platformAI,/askPlatformAI/);
  assert.match(platformAI,/className="pai-context-disclosure"/);
  assert.doesNotMatch(platformNav,/href:'\/app\/ai'/);
});
