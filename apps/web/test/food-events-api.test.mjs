import {test} from 'node:test';
import assert from 'node:assert/strict';
import {foodEventUrl,foodEventCursor,foodReconnectDelay} from '../src/food-events-api.mjs';
test('endpoint SSE tem escopo completo de tenant, empresa e filial',()=>{
 const url=foodEventUrl({tenantId:'t',id:'c'},'b');
 assert.equal(url,'/api/tenant-contexts/t/companies/c/branches/b/food/events');
 assert.equal(url.includes('?'),false);
});
test('cursor de eventos não aceita inflação, notação científica ou overflow bigint',()=>{
 assert.equal(foodEventCursor('0'),'0');
 assert.equal(foodEventCursor('9223372036854775807'),'9223372036854775807');
 for(const s of ['-1','+5','02','1e5','9223372036854775808','x',''])assert.equal(foodEventCursor(s),null);
});
test('backoff exponencial limitado e com jitter amortiza reconexões do mobile',()=>{
 assert.equal(foodReconnectDelay(0,0),1500);
 assert.equal(foodReconnectDelay(1,0),3000);
 assert.equal(foodReconnectDelay(20,0),30000);
 assert.equal(foodReconnectDelay(20,1),42000);
});
