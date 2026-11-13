import {test} from 'node:test';
import assert from 'node:assert/strict';
import {getFoodRecipe,replaceFoodRecipe,validRecipeParts} from '../src/food-recipes-api.mjs';
const t='11111111-1111-4111-8111-111111111111',p='22222222-2222-4222-8222-222222222222',
 s='33333333-3333-4333-8333-333333333333';
const company={tenantId:t,id:p},parts=[{stockItemId:s,quantityPerProduct:0.125}];
test('ficha aceita gramas/kg com precisão de 3 casas e rejeita quantidades falsas',()=>{
  assert.equal(validRecipeParts(parts),true);
  assert.equal(validRecipeParts([]),true);
  assert.equal(validRecipeParts([{...parts[0],quantityPerProduct:0.0001}]),false);
  assert.equal(validRecipeParts([parts[0],parts[0]]),false);
  assert.equal(validRecipeParts([{...parts[0],quantityPerProduct:-1}]),false);
});
test('salva receita restrita a produto/unidade com cookie, nunca chamada pública',async()=>{
  let called;
  const request=async(url,options)=>{
    called={url,options};
    return {ok:true,json:async()=>({productId:p,items:[{...parts[0],name:'Queijo',unit:'kg'}],replayed:false})};
  };
  const result=await replaceFoodRecipe(request,company,s,p,parts);
  assert.equal(result.items[0].quantityPerProduct,0.125);
  assert.equal(called.options.method,'PUT');
  assert.equal(called.options.credentials,'include');
  assert.deepEqual(JSON.parse(called.options.body),{items:parts});
  assert.ok(called.url.includes('/branches/'+s+'/food/products/'+p+'/recipe'));
});
test('recusa resposta incompleta e 403 sem inventar permissões',async()=>{
  await assert.rejects(getFoodRecipe(async()=>({ok:true,json:async()=>({productId:p,items:[],canManage:false})}),company,s,p),
    e=>e.code==='INVALID_RESPONSE');
  await assert.rejects(replaceFoodRecipe(async()=>({ok:false,status:403,json:async()=>({code:'FORBIDDEN'})}),company,s,p,parts),
    e=>e.status===403&&e.code==='FORBIDDEN');
});
