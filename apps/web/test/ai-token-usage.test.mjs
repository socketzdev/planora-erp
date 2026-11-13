import test from 'node:test';
import assert from 'node:assert/strict';
import {validAITokenUsage,tokenUsageLabel} from '../src/ai-token-usage.mjs';
test('uso reportado é metadado, não preço nem estimativa inventada',()=>{
 const usage={promptTokens:1000,responseTokens:200,totalTokens:1300};
 assert.equal(validAITokenUsage(usage),true);
 assert.match(tokenUsageLabel(usage),/1.300 tokens reportados pelo Gemini/);
 assert.match(tokenUsageLabel({promptTokens:null,responseTokens:null,totalTokens:null}),/não informados/);
 for(const invalid of [null,{},[],{promptTokens:100,responseTokens:200,totalTokens:100},
  {promptTokens:10,responseTokens:10,totalTokens:30,price:123},
  {promptTokens:-1,responseTokens:3,totalTokens:10},
  {promptTokens:0,responseTokens:0,totalTokens:Infinity}]){
  assert.equal(validAITokenUsage(invalid),false);
 }
});
