import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePosCart,createFoodPosSale,getFoodPosSales } from '../src/food-pos-api.mjs';
const company={tenantId:'tenant-a',id:'company-a'};
const line={productId:'product-a',quantity:2};
const sale={id:'sale-a',createdAt:'2026-11-12T02:00:00Z',method:'pix',amountCents:2400,
  items:[{productId:'product-a',name:'Água',unitPriceCents:1200,quantity:2}]};
test('carrinho do PDV rejeita quantidades indevidas e produtos duplicados',()=>{
  assert.deepEqual(validatePosCart([line],'pix'),[line]);
  assert.equal(validatePosCart([{...line,quantity:0}],'pix'),null);
  assert.equal(validatePosCart([line,line],'pix'),null);
  assert.equal(validatePosCart([line],'cheque'),null);
});
test('PDV envia somente IDs e quantidades com chave de idempotência',async()=>{
  let path,options;
  const fetcher=async(p,o)=>{path=p;options=o;return {ok:true,status:201,json:async()=>({sale,replayed:false})}};
  const result=await createFoodPosSale(fetcher,company,'branch-a',[line],'pix','uuid-key');
  assert.equal(result.sale.amountCents,2400);
  assert.equal(path,'/api/tenant-contexts/tenant-a/companies/company-a/branches/branch-a/food/pos/sales');
  assert.equal(options.headers['idempotency-key'],'uuid-key');
  assert.deepEqual(JSON.parse(options.body),{items:[line],method:'pix'});
  await assert.rejects(createFoodPosSale(fetcher,company,'branch-a',[], 'pix','key'),e=>e.code==='INVALID_SALE');
});
test('PDV lê vendas reais e rejeita total inconsistente com itens',async()=>{
  const fetcher=async()=>({ok:true,status:200,json:async()=>({sales:[sale],canSell:true})});
  assert.deepEqual(await getFoodPosSales(fetcher,company,'branch-a'),{sales:[sale],canSell:true});
  await assert.rejects(getFoodPosSales(async()=>({ok:true,status:200,json:async()=>({sales:[{...sale,amountCents:1}],canSell:true})}),company,'branch-a'),e=>e.code==='INVALID_RESPONSE');
  await assert.rejects(getFoodPosSales(fetcher,company,'branch-a',undefined,51),e=>e.code==='INVALID_QUERY');
});
