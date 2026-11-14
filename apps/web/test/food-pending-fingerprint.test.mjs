import {test} from 'node:test';
import assert from 'node:assert/strict';
import {preparePendingFingerprint,clearPendingFingerprint,hasPendingFingerprint} from '../src/food-pending-fingerprint.mjs';
const memory=()=>{const map=new Map();return {map,getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};};
const k1='11111111-1111-4111-8111-111111111111',k2='22222222-2222-4222-8222-222222222222';
test('lost delivery response reuses the same UUID after reload without storing customer PII',async()=>{
 const storage=memory(),payload=JSON.stringify({customerName:'Pessoa Teste',phone:'11999999999',address:'Rua Teste',items:[{productId:'a',quantity:1}]});
 assert.deepEqual(await preparePendingFingerprint(storage,'delivery','scope',payload,()=>k1),{key:k1,replayed:false});
 assert.equal(hasPendingFingerprint(storage,'delivery','scope'),true);
 assert.deepEqual(await preparePendingFingerprint(storage,'delivery','scope',payload,()=>k2),{key:k1,replayed:true});
 assert.equal(JSON.stringify([...storage.map]).includes('Rua Teste'),false);
 await assert.rejects(preparePendingFingerprint(storage,'delivery','scope',payload.replace('Rua Teste','Rua Nova'),()=>k2),/PENDING_PAYLOAD_MISMATCH/);
 assert.equal(clearPendingFingerprint(storage,'delivery','scope',k1),true);
 assert.equal(hasPendingFingerprint(storage,'delivery','scope'),false);
});
test('reservation and delivery attempts cannot share a slot; corrupt records fail closed',async()=>{
 const storage=memory();
 await preparePendingFingerprint(storage,'reservation','scope','{"table":"x"}',()=>k1);
 assert.equal(hasPendingFingerprint(storage,'delivery','scope'),false);
 assert.equal((await preparePendingFingerprint(storage,'delivery','scope','{"table":"x"}',()=>k2)).key,k2);
 storage.setItem('planora.food.pending-fingerprint.v1:reservation:scope','{bad');
 assert.throws(()=>hasPendingFingerprint(storage,'reservation','scope'),/INVALID_PENDING_RECORD/);
 await assert.rejects(preparePendingFingerprint(storage,'reservation','scope','{"table":"x"}',()=>k1),/INVALID_PENDING_RECORD/);
});
test('storage unavailable stops new mutation before network request',async()=>{
 const broken={getItem:()=>null,setItem:()=>{throw Error('quota full');}};
 await assert.rejects(preparePendingFingerprint(broken,'reservation','scope','{}',()=>k1),/quota full/);
});
