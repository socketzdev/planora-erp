// Live Gemini smoke check: explicit opt-in, no database writes or response logging.
import {proposeProductWithGemini} from '../dist/ai/agent-gemini.js';
import {planAgentOperationWithGemini} from '../dist/ai/agent-operation-gemini.js';
import {explicitNumbersMatch} from '../dist/ai/agent-operations.js';
import {inputContainsExactPrice} from '../dist/ai/agent-proposal.js';

if(process.env.PLANORA_AGENT_LIVE_SMOKE!=='1')
 throw Error('Defina PLANORA_AGENT_LIVE_SMOKE=1 para permitir chamadas ao Gemini.');
const apiKey=process.env.GEMINI_API_KEY;
if(!apiKey||apiKey.length<12)throw Error('GEMINI_API_KEY obrigatória apenas no backend.');
const options={apiKey,model:process.env.GEMINI_MODEL};
const checks=[
 {name:'product',
  run:()=>proposeProductWithGemini('Cadastre o produto Pizza Margherita por R$ 49,90 na categoria Pizzas',options),
  valid:r=>!!r.product&&inputContainsExactPrice('Cadastre o produto Pizza Margherita por R$ 49,90 na categoria Pizzas',r.product.priceCents)},
 {name:'table',
  run:()=>planAgentOperationWithGemini('Crie a mesa 12 na área Salão, com 4 lugares','food.table.create',options),
  valid:r=>!!r.data&&explicitNumbersMatch('food.table.create','Crie a mesa 12 na área Salão, com 4 lugares',r.data)},
 {name:'stock',
  run:()=>planAgentOperationWithGemini('Cadastre insumo farinha no estoque: 5 kg iniciais e mínimo de 2 kg','food.stock.create',options),
  valid:r=>!!r.data&&explicitNumbersMatch('food.stock.create','Cadastre insumo farinha no estoque: 5 kg iniciais e mínimo de 2 kg',r.data)}
];
let failed=0;
for(const check of checks){
 try{
  const result=await check.run();
  if(!check.valid(result))throw Error('VALIDATION_MISMATCH');
  console.log(JSON.stringify({case:check.name,result:'passed',model:result.model,totalTokens:result.tokenUsage.totalTokens}));
 }catch(error){
  failed++;
  const code=error&&typeof error==='object'&&'code'in error?String(error.code):'VALIDATION_FAILED';
  console.error(JSON.stringify({case:check.name,result:'failed',code}));
 }
}
if(failed)process.exitCode=1;
