import {test} from 'node:test';import assert from 'node:assert/strict';
import {readPaperPreference,savePaperPreference,validPaperSize,PAPER_KEY} from '../src/food-ticket-paper.mjs';
test('a bobina selecionada é validada e mantida em armazenamento local',()=>{
  const data=new Map();const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
  assert.equal(readPaperPreference(storage),'80');
  savePaperPreference(storage,'58');
  assert.equal(data.get(PAPER_KEY),'58');
  assert.equal(readPaperPreference(storage),'58');
  data.set(PAPER_KEY,'<script>');
  assert.equal(readPaperPreference(storage),'80');
  assert.equal(validPaperSize('80'),true);assert.equal(validPaperSize('42'),false);
  assert.throws(()=>savePaperPreference(storage,'42'),TypeError);
});
test('sem localStorage o navegador usa bobina padrão segura',()=>{
  assert.equal(readPaperPreference({getItem:()=>{throw new Error('blocked');}}),'80');
});
