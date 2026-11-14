import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareFoodPendingAdd,clearFoodPendingAdd,pendingFoodAddScope,prepareFoodPendingPartial,clearFoodPendingPartial,prepareFoodPendingStockCreate,clearFoodPendingStockCreate,prepareFoodPendingStockAdjust,clearFoodPendingStockAdjust,prepareFoodPendingPos,clearFoodPendingPos,readFoodPendingPos,prepareFoodPendingCashOpen,clearFoodPendingCashOpen,prepareFoodPendingCashMove,clearFoodPendingCashMove,readFoodPendingCashMove} from '../src/food-pending-add.mjs';
const scope=pendingFoodAddScope({tenantId:'tenant',id:'company'},'branch','table','session','product');
const k1='11111111-1111-4111-8111-111111111111',k2='22222222-2222-4222-8222-222222222222';
const memory=()=>{
 const map=new Map();
 return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>{map.set(k,v);},removeItem:k=>{map.delete(k);}};
};
test('a lost response reuses the durable key after a reload',()=>{
 const storage=memory(),payload=JSON.stringify({productId:'product',quantity:1,notes:''});
 assert.deepEqual(prepareFoodPendingAdd(storage,scope,payload,()=>k1),{key:k1,replayed:false});
 assert.deepEqual(prepareFoodPendingAdd(storage,scope,payload,()=>k2),{key:k1,replayed:true});
 assert.equal(clearFoodPendingAdd(storage,scope,k2),false);
 assert.equal(clearFoodPendingAdd(storage,scope,k1),true);
 assert.deepEqual(prepareFoodPendingAdd(storage,scope,payload,()=>k2),{key:k2,replayed:false});
});
test('a different payload cannot replace an uncertain intent',()=>{
 const storage=memory();
 prepareFoodPendingAdd(storage,scope,'{"quantity":1}',()=>k1);
 assert.throws(()=>prepareFoodPendingAdd(storage,scope,'{"quantity":2}',()=>k2),/PENDING_ADD_CONFLICT/);
});
test('intent keys are isolated by session and product',()=>{
 const storage=memory(),other=pendingFoodAddScope({tenantId:'tenant',id:'company'},'branch','table','session2','product');
 assert.equal(prepareFoodPendingAdd(storage,scope,'{}',()=>k1).key,k1);
 assert.equal(prepareFoodPendingAdd(storage,other,'{}',()=>k2).key,k2);
});
test('storage errors fail closed instead of dispatching an unsafe request',()=>{
 assert.throws(()=>prepareFoodPendingAdd({getItem:()=>null,setItem:()=>{throw Error('quota');}},scope,'{}',()=>k1),/quota/);
});
test('damaged persisted attempts do not silently become new ones',()=>{
 const storage=memory();storage.setItem('planora.food.pending-add.v1:'+encodeURIComponent(scope),'{');
 assert.throws(()=>prepareFoodPendingAdd(storage,scope,'{}',()=>k1),/PENDING_ADD_INVALID/);
});

test('a partial payment intent is durable, conflict-safe and independent of food additions',()=>{
 const storage=memory(),payload=JSON.stringify({sessionId:'s',method:'cash',amountCents:500});
 assert.deepEqual(prepareFoodPendingPartial(storage,scope,payload,()=>k1),{key:k1,replayed:false});
 assert.deepEqual(prepareFoodPendingPartial(storage,scope,payload,()=>k2),{key:k1,replayed:true});
 assert.throws(()=>prepareFoodPendingPartial(storage,scope,JSON.stringify({sessionId:'s',method:'cash',amountCents:600}),()=>k2),/PENDING_ADD_CONFLICT/);
 assert.equal(clearFoodPendingPartial(storage,scope,k1),true);
 assert.equal(prepareFoodPendingPartial(storage,scope,payload,()=>k2).key,k2);
 assert.equal(prepareFoodPendingAdd(storage,scope,payload,()=>k1).key,k1);
});

test('stock creation and stock adjustment both survive reload and use separate durable namespaces',()=>{
 const store=memory(),payload=JSON.stringify({quantity:3,reason:'compra'});
 assert.deepEqual(prepareFoodPendingStockAdjust(store,scope,payload,()=>k1),{key:k1,replayed:false});
 assert.deepEqual(prepareFoodPendingStockAdjust(store,scope,payload,()=>k2),{key:k1,replayed:true});
 assert.throws(()=>prepareFoodPendingStockAdjust(store,scope,JSON.stringify({quantity:4}),()=>k2),/PENDING_ADD_CONFLICT/);
 assert.equal(prepareFoodPendingStockCreate(store,scope,payload,()=>k2).key,k2);
 assert.equal(clearFoodPendingStockAdjust(store,scope,k1),true);
 assert.equal(prepareFoodPendingStockAdjust(store,scope,payload,()=>k2).key,k2);
 assert.equal(clearFoodPendingStockCreate(store,scope,k2),true);
});

test('POS sale pending payload can reconstruct checkout after reload, without recharging under a new key',()=>{
 const storage=memory(),payload=JSON.stringify({items:[{productId:'pizza',quantity:2}],method:'cash'});
 assert.equal(readFoodPendingPos(storage,scope),null);
 assert.deepEqual(prepareFoodPendingPos(storage,scope,payload,()=>k1),{key:k1,replayed:false});
 assert.deepEqual(readFoodPendingPos(storage,scope),{key:k1,payload});
 assert.throws(()=>prepareFoodPendingPos(storage,scope,JSON.stringify({items:[],method:'cash'}),()=>k2),/PENDING_ADD_CONFLICT/);
 assert.equal(clearFoodPendingPos(storage,scope,k2),false);
 assert.equal(clearFoodPendingPos(storage,scope,k1),true);
 assert.equal(readFoodPendingPos(storage,scope),null);
});

test('manual cash movements keep distinct retry keys between browser reloads and reject altered inputs',()=>{
 const storage=memory(),payload=JSON.stringify({kind:'sangria',amountCents:1000,note:'Troco',shiftId:'shift-a'});
 assert.equal(readFoodPendingCashMove(storage,scope),null);
 assert.equal(prepareFoodPendingCashMove(storage,scope,payload,()=>k1).key,k1);
 assert.deepEqual(readFoodPendingCashMove(storage,scope),{key:k1,payload});
 assert.throws(()=>prepareFoodPendingCashMove(storage,scope,payload.replace('1000','2000'),()=>k2),/PENDING_ADD_CONFLICT/);
 assert.equal(prepareFoodPendingCashOpen(storage,scope,'{}',()=>k2).key,k2);
 assert.equal(clearFoodPendingCashMove(storage,scope,k1),true);
 assert.equal(readFoodPendingCashMove(storage,scope),null);
 assert.equal(clearFoodPendingCashOpen(storage,scope,k2),true);
});
