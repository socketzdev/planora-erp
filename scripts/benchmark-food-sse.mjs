// Read-only load harness for an authorized SSE staging endpoint.
// Never sends credentials or customer data to logs.
import {performance} from 'node:perf_hooks';
import {pathToFileURL} from 'node:url';

export function benchmarkConfig(env){
 const raw=env.PLANORA_SSE_BENCH_URL,secret=env.PLANORA_SSE_BENCH_COOKIE;
 if(!raw||!secret)throw Error('PLANORA_SSE_BENCH_URL e PLANORA_SSE_BENCH_COOKIE obrigatórios');
 let url;try{url=new URL(raw);}catch{throw Error('INVALID_URL');}
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash||
    !/^\/api\/tenant-contexts\/[a-fA-F0-9-]+\/companies\/[a-fA-F0-9-]+\/branches\/[a-fA-F0-9-]+\/food\/events$/.test(url.pathname))
   throw Error('INVALID_SSE_URL');
 const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
 if(!local&&(url.protocol!=='https:'||env.PLANORA_SSE_BENCH_ALLOW_REMOTE!=='staging-only'))
   throw Error('REMOTE_REQUIRES_EXPLICIT_STAGING_ACK');
 const clients=Number(env.PLANORA_SSE_BENCH_CLIENTS??10),seconds=Number(env.PLANORA_SSE_BENCH_SECONDS??15);
 if(!Number.isInteger(clients)||clients<1||clients>120||!Number.isInteger(seconds)||seconds<2||seconds>120)
   throw Error('INVALID_BENCHMARK_LIMITS');
 return {url:url.href,cookie:secret,clients,seconds};
}
const percentile=(values,p)=>values.length?values[Math.min(values.length-1,Math.ceil(values.length*p)-1)]:null;
export async function benchmarkFoodSse(config,{fetcher=fetch,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 const controls=Array.from({length:config.clients},()=>new AbortController());
 const samples=[],statuses=[],consumers=[];let invalidations=0;
 try{
  await Promise.all(controls.map(async controller=>{
   const started=performance.now();
   try{
    const response=await fetcher(config.url,{
      headers:{cookie:config.cookie,'accept':'text/event-stream'},cache:'no-store',signal:controller.signal
    });
    statuses.push(response.status);
    if(response.status!==200||!response.body){controller.abort();return;}
    const reader=response.body.getReader();
    const first=await reader.read();
    if(first.done||!new TextDecoder().decode(first.value).includes('event: ready')){statuses.push('NOT_READY');controller.abort();return;}
    samples.push(performance.now()-started);
    consumers.push((async()=>{
      try{let buffer='';const decoder=new TextDecoder();while(!controller.signal.aborted){
        const x=await reader.read();if(x.done)break;buffer+=decoder.decode(x.value,{stream:true});
        let end;while((end=buffer.indexOf('\n'))!==-1){const line=buffer.slice(0,end).trim();buffer=buffer.slice(end+1);
          if(line==='event: invalidate')invalidations++;
        }
        if(buffer.length>8192)buffer=buffer.slice(-512);
      }}
      catch{/* Connection interrupted. This is captured by the initial status and load metrics. */}
      finally{try{reader.releaseLock();}catch{/* aborted */}}
    })());
   }catch{statuses.push('NETWORK_ERROR');}
  }));
  await sleep(config.seconds*1000);
 }finally{controls.forEach(c=>c.abort());await Promise.allSettled(consumers);}
 samples.sort((a,b)=>a-b);
 const occurrences=Object.fromEntries([...new Set(statuses)].map(k=>[String(k),statuses.filter(x=>x===k).length]));
 return {requested:config.clients,ready:samples.length,seconds:config.seconds,
  p50Ms:percentile(samples,.5),p95Ms:percentile(samples,.95),p99Ms:percentile(samples,.99),
  statuses:occurrences,invalidations};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const result=await benchmarkFoodSse(benchmarkConfig(process.env));
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
  if(result.ready<result.requested)process.exitCode=1;
 }catch(error){process.stderr.write((error instanceof Error?error.message:'BENCH_FAILED')+'\n');process.exitCode=1;}
}
