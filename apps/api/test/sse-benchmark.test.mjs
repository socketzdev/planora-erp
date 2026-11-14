import {test} from 'node:test';
import assert from 'node:assert/strict';
import {benchmarkConfig,benchmarkFoodSse} from '../../../scripts/benchmark-food-sse.mjs';
const id='11111111-1111-4111-8111-111111111111';
const endpoint='http://127.0.0.1:9999/api/tenant-contexts/'+id+'/companies/'+id+'/branches/'+id+'/food/events';
test('SSE benchmark is read-only and local by default',()=>{
 const config=benchmarkConfig({PLANORA_SSE_BENCH_URL:endpoint,PLANORA_SSE_BENCH_COOKIE:'test-only',
 PLANORA_SSE_BENCH_CLIENTS:'3',PLANORA_SSE_BENCH_SECONDS:'2'});
 assert.equal(config.clients,3);assert.equal(config.seconds,2);
 assert.throws(()=>benchmarkConfig({...{PLANORA_SSE_BENCH_COOKIE:'test-only'},PLANORA_SSE_BENCH_URL:endpoint+'?token=bad'}),/INVALID_SSE_URL/);
 assert.throws(()=>benchmarkConfig({PLANORA_SSE_BENCH_URL:endpoint.replace('127.0.0.1:9999','example.test'),PLANORA_SSE_BENCH_COOKIE:'test-only'}),/REMOTE_REQUIRES/);
 assert.throws(()=>benchmarkConfig({PLANORA_SSE_BENCH_URL:endpoint,PLANORA_SSE_BENCH_COOKIE:'test-only',PLANORA_SSE_BENCH_CLIENTS:'121'}),/INVALID_BENCHMARK_LIMITS/);
});
test('SSE harness returns deterministic success and failure metrics without leaking credentials',async()=>{
 const encoder=new TextEncoder();
 const fake=async()=>new Response(new ReadableStream({start(controller){controller.enqueue(encoder.encode('retry: 5000\nevent: ready\ndata: {}\n\n'));controller.enqueue(encoder.encode('id: 1\nevent: invalidate\ndata: {}\n\n'));controller.close();}}),
 {status:200,headers:{'content-type':'text/event-stream'}});
 const r=await benchmarkFoodSse({url:endpoint,cookie:'super-secret',clients:2,seconds:2},{fetcher:fake,sleep:async()=>{}});
 assert.equal(r.ready,2);assert.equal(r.statuses['200'],2);assert.equal(r.invalidations,2);
 assert.equal(JSON.stringify(r).includes('super-secret'),false);
});

test('SSE fragmented ready and invalidate frames are counted correctly',async()=>{
 const enc=new TextEncoder();
 const fake=async()=>new Response(new ReadableStream({start(c){
   const lf=String.fromCharCode(10);
   // Deliberately split event names and the SSE frame boundary across chunks.
   for(const text of [
     'retry: 5000'+lf+'eve',
     'nt: rea',
     'dy'+lf+'data: {}'+lf+lf+'id: 1'+lf+'event: inv',
     'alidate'+lf+'data: {}'+lf+lf
   ])c.enqueue(enc.encode(text));
   c.close();
 }}),{status:200});
 const r=await benchmarkFoodSse({url:endpoint,cookie:'test',clients:2,seconds:2},{fetcher:fake,sleep:async()=>{}});
 assert.equal(r.ready,2);
 assert.equal(r.invalidations,2);
});
