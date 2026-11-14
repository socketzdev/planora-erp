import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const rules=[
 ['food-pos.css',['fd-pos-stepper button','min-height:44px']],
 ['styles/food/delivery.css',['fd-delivery-actions button','min-height:44px']],
 ['styles/food/recipes.css',['fd-recipe-line>button','min-width:44px']],
 ['styles/food/ticket-and-waiter.css',['fd-ticket-paper button','min-height:44px']],
 ['styles/platform/apple-operations.css',['platform-ops-filters button','min-height:44px']],
 ['styles/platform/apple-plans.css',['platform-plan-card-footer button','min-height:44px']],
];
test('coarse pointers receive at least 44px controls in core Food and platform surfaces',async()=>{
 for(const [path,tokens] of rules){
  const css=await readFile(new URL('../src/'+path,import.meta.url),'utf8');
  assert.ok(css.includes('@media(pointer:coarse)'),path);
  const override=css.slice(css.lastIndexOf('@media(pointer:coarse)'));
  for(const token of tokens)assert.ok(override.includes(token),path+' lacks '+token);
 }
});
