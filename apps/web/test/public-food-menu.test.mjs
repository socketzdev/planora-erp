import {test} from 'node:test';
import assert from 'node:assert/strict';
import {qrcode} from '../src/vendor/qrcode-generator.mjs';
import {publicMenuHref,readPublicMenuConfig,updatePublicMenuConfig,PublicMenuError} from '../src/food-public-menu-api.mjs';
const company={tenantId:'11111111-1111-4111-8111-111111111111',id:'22222222-2222-4222-8222-222222222222'};
const branch='33333333-3333-4333-8333-333333333333',id='44444444-4444-4444-8444-444444444444';
test('QR é gerado localmente sem serviço externo, com link para a unidade',()=>{
 const href=publicMenuHref('https://food.example/',id);
 assert.equal(href,'https://food.example/menu/'+id);
 const qr=qrcode(0,'M');qr.addData(href);qr.make();
 assert.ok(qr.createDataURL(5,20).startsWith('data:image/gif;base64,'));
});
test('publicação só é permitida por ação explícita, com credenciais do gerente',async()=>{
 const calls=[];
 const fetcher=async(url,options)=>{calls.push({url,options});return {ok:true,status:200,json:async()=>({enabled:true,publicId:id,updatedAt:null,readOnly:true})};};
 const state=await readPublicMenuConfig(fetcher,company,branch);
 assert.equal(state.enabled,true);
 await updatePublicMenuConfig(fetcher,company,branch,'enable');
 assert.equal(calls[0].options.credentials,'include');
 assert.equal(calls[1].options.method,'POST');
 assert.equal(JSON.parse(calls[1].options.body).action,'enable');
 assert.ok(calls[1].url.includes('/food/public-menu'));
 await assert.rejects(updatePublicMenuConfig(fetcher,company,branch,'delete'),e=>e instanceof PublicMenuError);
 assert.equal(calls.length,2);
});
test('resposta de configuração sem contrato mínimo é rejeitada',async()=>{
 const fetcher=async()=>({ok:true,status:200,json:async()=>({enabled:true,publicId:id})});
 await assert.rejects(readPublicMenuConfig(fetcher,company,branch),e=>e.code==='INVALID_RESPONSE');
});
