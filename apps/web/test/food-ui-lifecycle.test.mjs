import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = name => readFile(new URL('../src/'+name, import.meta.url),'utf8');

test('waiter revalidation is fail-closed without unmounting an active table workflow',async()=>{
  const [source,css] = await Promise.all([read('FoodDashboard.tsx'),read('styles/food/hig-2026.css')]);
  assert.match(source,/authorizedWorkspaceMode\(mode,validatedScope,roleScope\)/);
  assert.match(source,/setVerifyingRole\(true\)/);
  assert.match(source,/inert=\{sidebar \|\| verifyingRole \? true : undefined\}/);
  assert.match(source,/inert=\{verifyingRole \? true : undefined\}/);
  assert.match(source,/className="fd-role-recheck" role="status"/);
  assert.doesNotMatch(source,/setSidebar\(false\);\s*setMode\('loading'\)/);
  assert.match(css,/\.fd-app \.fd-role-recheck\s*\{[^}]*background:\s*#ffffff;/s);
});

test('table modal closure clears pending flow and nested tickets own Escape',async()=>{
  const source=await read('FoodMesasPage.tsx');
  assert.match(source,/const closeDetails = \(\) => \{[\s\S]*?setShowDetail\(false\);[\s\S]*?setFlow\(null\);/);
  assert.match(source,/document\.querySelector\('\.fd-ticket-dialog'\)/);
  assert.match(source,/onClose=\{closeDetails\}/);
  assert.match(source,/aria-label="Fechar detalhes" onClick=\{closeDetails\}/);
  assert.match(source,/onSelect=\{element => \{ setFlow\(null\); setDoneMsg\(''\);/);
});
