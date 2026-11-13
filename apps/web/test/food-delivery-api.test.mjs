import test from 'node:test';
import assert from 'node:assert/strict';
import {validateDeliveryInput,createFoodDelivery,advanceFoodDelivery,receiveFoodDelivery,getFoodDeliveries} from '../src/food-delivery-api.mjs';
const company={tenantId:'tenant',id:'company'},branch='branch';
const id='11111111-1111-4111-8111-111111111111';
const form={customerName:' Maria ',phone:'(11) 99999-8888',address:'Rua Verde, 123',
  notes:'Sem cebola',items:[{productId:id,quantity:2}]};
const valid=validateDeliveryInput(form);
test('pedido de delivery normaliza contato e rejeita produto duplicado',()=>{
  assert.deepEqual(valid,{...form,customerName:'Maria',phone:'11999998888'});
  assert.equal(validateDeliveryInput({...form,items:[form.items[0],form.items[0]]}),null);
  assert.equal(validateDeliveryInput({...form,phone:'12'}),null);
  assert.equal(validateDeliveryInput({...form,address:'x'}),null);
});
test('criação carrega chave de idempotência e dados normalizados',async()=>{
  let seen;
  const fetcher=async(url,options)=>{seen={url,options};return {ok:true,json:async()=>({id,totalCents:3000,replayed:false})}};
  assert.equal((await createFoodDelivery(fetcher,company,branch,form,id)).totalCents,3000);
  assert.equal(seen.options.headers['idempotency-key'],id);
  assert.equal(JSON.parse(seen.options.body).phone,'11999998888');
  assert.ok(seen.url.endsWith('/food/deliveries'));
});
test('status e recebimento manual usam endpoints separados',async()=>{
  const calls=[];
  const fetcher=async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});
    return {ok:true,json:async()=>url.endsWith('/transition')
      ?{state:'preparing',replayed:false}:{method:'cash',amountCents:3000,replayed:false}};
  };
  assert.equal((await advanceFoodDelivery(fetcher,company,branch,id,'preparing')).state,'preparing');
  assert.equal((await receiveFoodDelivery(fetcher,company,branch,id,'cash')).amountCents,3000);
  assert.deepEqual(calls.map(x=>x.body),[{state:'preparing'},{method:'cash'}]);
  await assert.rejects(advanceFoodDelivery(fetcher,company,branch,id,'open'),e=>e.code==='INVALID_STATE');
});
test('leitura não aceita pedidos com recebimento inconsistente',async()=>{
  const order={id,state:'delivered',customerName:'Maria',phone:'11999998888',address:'Rua',
    notes:'',totalCents:100,createdAt:'2026-11-13T00:00:00Z',updatedAt:'2026-11-13T00:00:00Z',
    paidAt:null,paidMethod:null,items:[{productId:id,name:'Pizza',unitPriceCents:100,quantity:1}]};
  const fetcher=async()=>({ok:true,json:async()=>({orders:[order],canManage:true})});
  assert.equal((await getFoodDeliveries(fetcher,company,branch)).orders.length,1);
  await assert.rejects(getFoodDeliveries(async()=>({ok:true,json:async()=>({
    orders:[{...order,paidMethod:'cash'}],canManage:true
  })}),company,branch),e=>e.code==='INVALID_RESPONSE');
});
