import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../src/'+path,import.meta.url),'utf8');
test('Food Hub workflows are gated by explicit controls and show worker-only behavior',()=>{
 const sidebar=read('AIHubSidebar.tsx');
 const page=read('FoodAIPage.tsx');
 const panel=read('FoodAgentWorkflows.tsx');
 const css=read('styles/food/planora-ai.css');
 assert.match(sidebar,/workflowPanel/);
 assert.match(sidebar,/aria-selected=\{tab==='workflows'\}/);
 assert.match(page,/workflowPanel=\{<FoodAgentWorkflows company=\{company\} branchId=\{branchId\}\/>\}/);
 assert.match(panel,/saveAgentWorkflow/);
 assert.match(panel,/getAgentWorkflows/);
 assert.match(panel,/onClick=\{\(\)=>void save\(def.kind,true\)\}/);
 assert.match(panel,/onClick=\{\(\)=>void save\(def.kind,false\)\}/);
 assert.match(panel,/worker do Planora deve estar rodando/);
 assert.match(css,/prefers-reduced-motion:reduce/);
});
