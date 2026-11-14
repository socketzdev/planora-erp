import {test} from 'node:test';
import assert from 'node:assert/strict';
import {foodSectionFromSearch,foodSectionHref} from '../src/food-navigation.mjs';
const items=[{key:'overview',path:'visao-geral'},{key:'tables',path:'mesas'},
 {key:'ai',path:'inteligencia'},{key:'pos',path:'pdv'}];
test('Food navigation supports direct links and ignores invalid sections',()=>{
 assert.equal(foodSectionFromSearch('','overview'===items[0].key?items:[], 'overview'),'overview');
 assert.equal(foodSectionFromSearch('?secao=mesas',items,'overview'),'tables');
 assert.equal(foodSectionFromSearch('?secao=inteligencia',items,'overview'),'ai');
 assert.equal(foodSectionFromSearch('?secao=unexpected',items,'overview'),'overview');
 assert.equal(foodSectionFromSearch('?secao=javascript%3Aalert(1)',items,'overview'),'overview');
});
test('Food URL navigation preserves other URL parameters and safe paths',()=>{
 const base='https://localhost:8443/food?empresa=exemplo#painel';
 const mesas=foodSectionHref(base,'tables',items);
 assert.equal(mesas,'/food?empresa=exemplo&secao=mesas#painel');
 assert.equal(foodSectionFromSearch(new URL('https://localhost'+mesas).search,items,'overview'),'tables');
 const back=foodSectionHref('https://localhost'+mesas,'overview',items);
 assert.equal(back,'/food?empresa=exemplo#painel');
 assert.throws(()=>foodSectionHref(base,'unauthorized',items),/UNKNOWN_FOOD_SECTION/);
});
