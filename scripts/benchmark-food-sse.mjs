// Read-only load harness for an authorized SSE staging endpoint.
// Never sends credentials or customer data to logs.
import {performance} from 'node:perf_hooks';
import {pathToFileURL} from 'node:url';
import {lstat,readFile} from 'node:fs/promises';
import path from 'node:path';

export function benchmarkConfig(env){
 const raw=env.PLANORA_SSE_BENCH_URL,secret=env.PLANORA_SSE_BENCH_COOKIE;
 const cookiesFile=env.PLANORA_SSE_BENCH_COOKIES_FILE;
 if(!raw||Boolean(secret)===Boolean(cookiesFile))throw Error('EXACTLY_ONE_BENCHMARK_COOKIE_SOURCE_REQUIRED');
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
 return {url:url.href,cookie:secret??null,cookiesFile:cookiesFile??null,clients,seconds};
}
// Load credentials from an owner-only regular file. Never echo their contents.
export async function readBenchmarkCookies(filename){
 if(typeof filename!=='string'||!path.isAbsolute(filename))throw Error('INVALID_COOKIE_FILE');
 const info=await lstat(filename);
 if(!info.isFile()||info.isSymbolicLink()||(info.mode&0o077)!==0
   ||(process.getuid&&info.uid!==process.getuid())||info.size>256*1024)throw Error('INSECURE_COOKIE_FILE');
 let parsed;try{parsed=JSON.parse(await readFile(filename,'utf8'));}catch{throw Error('INVALID_COOKIE_FILE');}
 if(!Array.isArray(parsed)||parsed.length<1||parsed.length>120
   ||parsed.some(value=>typeof value!=='string'||value.length<8||value.length>4096
     ||!value.includes('=')||/[\u0000-\u001f\u007f]/.test(value)||value.trim()!==value)
   ||new Set(parsed).size!==parsed.length)throw Error('INVALID_COOKIE_FILE');
 return parsed;
}
const percentile=(values,p)=>values.length?values[Math.min(values.length-1,Math.ceil(values.length*p)-1)]:null;
export async function benchmarkFoodSse(config,{fetcher=fetch,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 if(!config.cookie&&(!Array.isArray(config.cookies)||!config.cookies.length))
  throw Error('BENCHMARK_COOKIES_MISSING');
 const controls=Array.from({length:config.clients},()=>new AbortController());
 const samples=[],statuses=[],consumers=[];let invalidations=0;
 // A silent proxy or a never-ending handshake must not hang the load test.
 const startDeadline=setTimeout(()=>controls.forEach(c=>c.abort()),15000);
 try{
  await Promise.all(controls.map(async (controller,index)=>{
   const started=performance.now();
   try{
    const response=await fetcher(config.url,{
      headers:{cookie:config.cookies?.length?config.cookies[index%config.cookies.length]:config.cookie,'accept':'text/event-stream'},cache:'no-store',signal:controller.signal
    });
    statuses.push(response.status);
    if(response.status!==200||!response.body){controller.abort();return;}
    const reader=response.body.getReader(),decoder=new TextDecoder();
    let buffer='',ready=false;
    const consume=chunk=>{
      buffer+=decoder.decode(chunk,{stream:true});
      // SSE is framed by blank lines; neither a ready event nor a line is
      // guaranteed to arrive in a single TCP/ReadableStream chunk.
      buffer=buffer.replace(/\r\n/g,'\n');
      let end;
      while((end=buffer.indexOf('\n\n'))!==-1){
        const frame=buffer.slice(0,end),match=/(?:^|\n)event:\s*([^\n]+)/.exec(frame);
        buffer=buffer.slice(end+2);
        const name=match?.[1]?.trim();
        if(name==='ready')ready=true;
        else if(name==='invalidate'&&ready)invalidations++;
      }
      if(buffer.length>8192)throw Error('INVALID_SSE_FRAME');
    };
    try{
      while(!ready&&!controller.signal.aborted){
        const x=await reader.read();
        if(x.done)break;
        consume(x.value);
      }
      if(!ready){statuses.push('NOT_READY');controller.abort();return;}
      samples.push(performance.now()-started);
      consumers.push((async()=>{
        try{
          while(!controller.signal.aborted){
            const x=await reader.read();if(x.done)break;
            consume(x.value);
          }
        }catch{/* Stream interruption is represented by the initial status and readiness. */}
        finally{try{reader.releaseLock();}catch{/* aborted */}}
      })());
    }catch{statuses.push('NOT_READY');controller.abort();}
   }catch{statuses.push('NETWORK_ERROR');}
  }));
  clearTimeout(startDeadline);
  await sleep(config.seconds*1000);
 }finally{clearTimeout(startDeadline);controls.forEach(c=>c.abort());await Promise.allSettled(consumers);}
 samples.sort((a,b)=>a-b);
 const occurrences=Object.fromEntries([...new Set(statuses)].map(k=>[String(k),statuses.filter(x=>x===k).length]));
 return {requested:config.clients,ready:samples.length,seconds:config.seconds,
  p50Ms:percentile(samples,.5),p95Ms:percentile(samples,.95),p99Ms:percentile(samples,.99),
  statuses:occurrences,invalidations};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const config=benchmarkConfig(process.env);
  if(config.cookiesFile)config.cookies=await readBenchmarkCookies(config.cookiesFile);
  const result=await benchmarkFoodSse(config);
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
  if(result.ready<result.requested)process.exitCode=1;
 }catch(error){process.stderr.write((error instanceof Error?error.message:'BENCH_FAILED')+'\n');process.exitCode=1;}
}
