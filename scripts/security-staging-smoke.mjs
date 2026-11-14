// Read-only, low-volume staging acceptance probe. Never run against production.
import {pathToFileURL} from 'node:url';

const validId='00000000-0000-4000-8000-000000000001';
const food='/api/tenant-contexts/'+validId+'/companies/'+validId+'/branches/'+validId+'/food';
const checks=[
  ['/health',200,false],
  ['/ready',200,false],
  ['/api/auth/capabilities',200,true],
  ['/api/tenant-contexts',401,true],
  ['/api/platform/access',401,true],
  ['/api/platform/companies',401,true],
  ['/api/platform/operations',401,true],
  ['/api/platform/roles',401,true],
  [food+'/tables',401,true],
  [food+'/customers',401,true],
  [food+'/stock',401,true],
  [food+'/pos/sales',401,true],
  [food+'/cash-shifts',401,true],
  [food+'/print-jobs',401,true],
  [food+'/events',401,true],
  [food+'/deliveries',401,true],
  [food+'/reservations',401,true]
];

export function stagingSmokeConfig(env){
  let url;
  try{url=new URL(env.PLANORA_STAGING_URL??'');}
  catch{throw Error('STAGING_URL_INVALID');}
  const host=env.PLANORA_STAGING_EXPECTED_HOST;
  const loopback=['127.0.0.1','localhost','[::1]'].includes(url.hostname);
  if(env.PLANORA_STAGING_ACK!=='isolated-staging-synthetic-only'
    ||typeof host!=='string'||host!==url.hostname
    ||url.username||url.password||url.pathname!=='/'||url.search||url.hash
    ||(loopback?url.protocol!=='http:'&&url.protocol!=='https:':url.protocol!=='https:')
    ||(!loopback&&!/(?:^|[.-])(?:staging|stage|homolog|preview)(?:[.-]|$)/i.test(host))
    ||env.NODE_TLS_REJECT_UNAUTHORIZED==='0')
    throw Error('STAGING_TARGET_REJECTED');
  return {origin:url.origin,remote:!loopback};
}

function protectedHeaders(headers,remote){
  const h=name=>(headers.get(name)??'').toLowerCase();
  return h('cache-control').includes('no-store')
    &&h('x-content-type-options')==='nosniff'
    &&h('x-frame-options')==='deny'
    &&h('referrer-policy')==='no-referrer'
    &&h('content-security-policy').includes("frame-ancestors 'none'")
    &&(!remote||h('strict-transport-security').includes('max-age='));
}

export async function runStagingSmoke(config,fetcher=fetch){
  const results=[];
  for(const [path,expected,api] of checks){
    try{
      // No cookies, authorization, payloads or state-changing methods.
      const response=await fetcher(config.origin+path,{
        method:'GET',redirect:'error',cache:'no-store',
        headers:{accept:'application/json'},
        signal:AbortSignal.timeout(5000)
      });
      const headersOk=!api||protectedHeaders(response.headers,config.remote);
      const statusOk=response.status===expected;
      // Discard response body; avoid collecting any tenant data.
      await response.body?.cancel();
      results.push({path,expected,actual:response.status,headersOk,passed:statusOk&&headersOk});
    }catch{
      results.push({path,expected,actual:null,headersOk:false,passed:false,error:'NETWORK_OR_TLS_FAILURE'});
    }
  }
  return {
    kind:'planora-staging-unauthenticated-security-smoke',
    startedAt:new Date().toISOString(),origin:config.origin,
    checks:results,passed:results.every(result=>result.passed)
  };
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const config=stagingSmokeConfig(process.env);
    const report=await runStagingSmoke(config);
    process.stdout.write(JSON.stringify(report,null,2)+'\n');
    if(!report.passed)process.exitCode=1;
  }catch(error){
    process.stderr.write((error instanceof Error?error.message:'STAGING_SMOKE_FAILED')+'\n');
    process.exitCode=1;
  }
}
