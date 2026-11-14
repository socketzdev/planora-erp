import test from 'node:test';
import assert from 'node:assert/strict';
import {buildQuickFoodCompany,foodSegmentsFromCatalog} from '../src/platform-company-quick.mjs';

test('quick creation generates only the existing backend fields and safe BR defaults',()=>{
  const result=buildQuickFoodCompany({
    name:'  Pizzaria do Centro  ',email:'  gerente@example.test ',phone:'  (17) 90000-0000  ',
    document:'',segmentName:'  Pizzarias  ',ecosystemId:'beauty',country:'US',currency:'USD',
    legalName:'FORGED',unknown:'unexpected'
  });
  assert.equal(result.name,'Pizzaria do Centro');
  assert.equal(result.email,'gerente@example.test');
  assert.equal(result.ecosystemId,'food');
  assert.equal(result.segmentName,'Pizzarias');
  assert.equal(result.country,'BR');
  assert.equal(result.currency,'BRL');
  assert.equal(result.locale,'pt-BR');
  assert.equal(result.timezone,'America/Sao_Paulo');
  assert.equal(result.document,'');
  assert.equal(result.legalName,'');
  assert.equal(result.phone,'(17) 90000-0000');
  assert.equal(Object.keys(result).length,19);
  assert.equal(Object.hasOwn(result,'unknown'),false);
});

test('only catalog-published Food segments are selectable; never infer from future ecosystems',()=>{
  const catalog=[{id:'beauty',segments:[{name:'Barbearias'}]},{id:'food',segments:[{name:'Restaurantes'},{name:'Pizzarias'}]}];
  assert.deepEqual(foodSegmentsFromCatalog(catalog),['Restaurantes','Pizzarias']);
  assert.deepEqual(foodSegmentsFromCatalog([{id:'beauty',segments:[{name:'Barbearias'}]}]),[]);
  assert.deepEqual(foodSegmentsFromCatalog(null),[]);
});
