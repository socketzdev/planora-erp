import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../src/'+path,import.meta.url),'utf8');

test('Food and Superadmin use the shared AI Hub with real sidebar tabs and no permanent browser storage',()=>{
 const rail=read('AIHubSidebar.tsx');
 const food=read('FoodAIPage.tsx');
 const platform=read('PlatformAIPage.tsx');
 for(const source of [food,platform]){
  assert.match(source,/<AIHubSidebar/);
  assert.match(source,/newHubConversation/);
  assert.match(source,/addHubMessage/);
  assert.match(source,/addHubEvent/);
  assert.match(source,/matchMedia\('\(min-width:761px\)'\)/);
  assert.doesNotMatch(source,/\blocalStorage\b|\bsessionStorage\b/);
 }
 for(const section of ['Conversas recentes','Ferramentas disponíveis','Atividade da conversa atual'])
  assert.ok(rail.includes(section),section);
 assert.match(rail,/disabled=\{disabled\}/);
 assert.match(rail,/<TabsTrigger value="chats"/);
 assert.match(rail,/<TabsContent value="activity"/);
 assert.match(rail,/hubRecent\(chats,filter\)/);
 assert.match(rail,/sem salvamento permanente/);
});
test('motion is optional, cards have confirmations, and expiration disables unsafe actions',()=>{
 const css=read('styles/food/planora-ai.css');
 const action=read('FoodAgentActionCard.tsx');
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(css,/\.pai-layout\.pai-hub-layout/);
 assert.match(css,/@keyframes pai-agent-appear/);
 assert.match(css,/\.pai-hub-events/);
 assert.match(action,/remaining===0/);
 assert.match(action,/disabled=\{busy\|\|expired\}/);
 assert.match(action,/onClick=\{onConfirm\}/);
 assert.match(action,/onClick=\{onReject\}/);
});
