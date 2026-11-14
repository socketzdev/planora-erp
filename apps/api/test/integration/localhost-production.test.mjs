// Actual Node production-mode integration behind an ephemeral HTTPS loopback proxy.
// Uses only synthetic identities and the disposable local planora_test database.
// This test does not claim production hosting, external TLS/SMTP, or physical hardware coverage.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import http from 'node:http';
import https from 'node:https';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import {hashPassword} from 'better-auth/crypto';

const roles=[
  ['TEST_DATABASE_URL','planora_runtime'],
  ['TEST_IDENTITY_DATABASE_URL','planora_identity'],
  ['TEST_PLATFORM_CONTROL_DATABASE_URL','planora_control'],
  ['TEST_PROVISION_DATABASE_URL','planora_worker']
];
for(const [key,role] of roles){
  const u=new URL(process.env[key]??'');
  if(!['postgres:','postgresql:'].includes(u.protocol)
    ||u.hostname!=='127.0.0.1'||u.pathname!=='/planora_test'
    ||u.username!==role||u.search||u.hash||!u.password)
    throw Error('ISOLATED_LOCAL_TEST_DATABASE_REQUIRED_'+key);
}
const webDir=fileURLToPath(new URL('../../../web/dist/',import.meta.url));
const contentTypes={'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.ico':'image/x-icon'};

test('production mode: HTTPS localhost, compiled UI, secure login, isolated API and worker', {timeout:60000}, async()=>{
  const directory=await mkdtemp(join(tmpdir(),'planora-localprod-test-'));
  const key=join(directory,'key.pem'),certificate=join(directory,'cert.pem');
  let tls,api,worker,identity;
  const userId=randomUUID(),email='prod-local-'+userId+'@example.test';
  const password='only-synthetic-local-2026';
  let inserted=false;
  try{
    // Generate a per-run, self-signed local certificate and explicitly trust only
    // that certificate in the test client. Never disable TLS verification globally.
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
      '-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1',
      '-keyout',key,'-out',certificate],{stdio:'ignore',timeout:15000});
    const [keyPem,certPem,html]=await Promise.all([
      readFile(key),readFile(certificate),readFile(join(webDir,'index.html'),'utf8')
    ]);
    assert.match(html,/<html/i,'the built frontend must exist before integration tests');
    tls=https.createServer({key:keyPem,cert:certPem},(incoming,outgoing)=>{
      const pathname=new URL(incoming.url??'/', 'https://localhost').pathname;
      if(pathname.startsWith('/api/')||pathname==='/health'||pathname==='/ready'){
        // Reverse proxy MUST overwrite client-controlled IP assertion.
        const upstream=http.request({hostname:'127.0.0.1',port:19961,
          path:incoming.url,method:incoming.method,
          headers:{...incoming.headers,'x-planora-client-ip':'127.0.0.1','x-forwarded-proto':'https'}},
          response=>{outgoing.writeHead(response.statusCode??502,response.headers);response.pipe(outgoing);});
        upstream.on('error',()=>{if(!outgoing.headersSent)outgoing.writeHead(502);outgoing.end();});
        incoming.pipe(upstream);
        return;
      }
      if(incoming.method!=='GET'){outgoing.writeHead(405).end();return;}
      if(pathname==='/'||pathname==='/app'||pathname.startsWith('/app/')){
        outgoing.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end(html);return;
      }
      if(pathname.startsWith('/assets/')&&!pathname.includes('..')){
        const file=resolve(webDir,'.'+pathname);
        if(!file.startsWith(resolve(webDir)+'/')){outgoing.writeHead(404).end();return;}
        void readFile(file).then(bytes=>outgoing.writeHead(200,{
          'content-type':contentTypes[extname(file)]??'application/octet-stream'
        }).end(bytes)).catch(()=>outgoing.writeHead(404).end());
        return;
      }
      outgoing.writeHead(404).end();
    });
    await new Promise((ok,fail)=>{tls.once('error',fail);tls.listen(0,'127.0.0.1',ok);});
    const edgePort=tls.address().port,origin='https://localhost:'+edgePort;
    const environment={...process.env,
      NODE_ENV:'production',PORT:'19961',
      DATABASE_URL:process.env.TEST_DATABASE_URL,
      IDENTITY_DATABASE_URL:process.env.TEST_IDENTITY_DATABASE_URL,
      PLATFORM_CONTROL_DATABASE_URL:process.env.TEST_PLATFORM_CONTROL_DATABASE_URL,
      BETTER_AUTH_URL:origin,WEB_ORIGIN:origin,
      PLANORA_TRUSTED_PROXY_IP:'127.0.0.1',
      BETTER_AUTH_SECRET:'local-prod-ci-secret-unique-and-not-for-real-installations',
      PLATFORM_MFA_SECRET:'different-local-prod-ci-mfa-secret-not-for-real-installations'
    };
    delete environment.SMTP_HOST;delete environment.GOOGLE_CLIENT_ID;delete environment.GOOGLE_CLIENT_SECRET;
    api=spawn(process.execPath,['dist/main.js'],{env:environment,stdio:'ignore'});
    const request=(pathname,{method='GET',body,cookie,originHeader=origin,spoofIp}={})=>new Promise((ok,fail)=>{
      const data=body===undefined?null:Buffer.from(JSON.stringify(body));
      const req=https.request({hostname:'127.0.0.1',port:edgePort,path:pathname,method,
        ca:certPem,timeout:4000,headers:{
          host:'localhost:'+edgePort,origin:originHeader,
          ...(data?{'content-type':'application/json','content-length':data.length}:{}),
          ...(cookie?{cookie}:{}),...(spoofIp?{'x-planora-client-ip':spoofIp}:{})
        }},res=>{
          const chunks=[];res.on('data',c=>chunks.push(c));
          res.on('end',()=>ok({status:res.statusCode,headers:res.headers,
            text:Buffer.concat(chunks).toString('utf8')}));
        });
      req.on('timeout',()=>req.destroy(new Error('LOCAL_HTTPS_TIMEOUT')));
      req.on('error',fail);req.end(data??undefined);
    });
    let readiness=null;
    for(let n=0;n<100;n++){
      if(api.exitCode!==null)throw Error('PRODUCTION_API_EXITED_EARLY');
      try{const response=await request('/ready');if(response.status===200){readiness=response;break;}}
      catch{}
      await delay(100);
    }
    assert.equal(readiness?.status,200,'production API must be ready behind HTTPS');
    assert.equal((await request('/')).status,200,'compiled homepage must load');
    assert.equal((await request('/app')).status,200,'SPA deep links must load');
    const asset=html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
    assert.ok(asset,'built frontend must reference a JS asset');
    const js=await request(asset);assert.equal(js.status,200);
    assert.match(js.headers['content-type']??'',/javascript/);
    const capability=await request('/api/auth/capabilities');
    assert.equal(capability.status,200);
    assert.match(capability.headers['cache-control']??'',/no-store/);
    assert.equal(capability.headers['x-frame-options'],'DENY');
    assert.match(capability.headers['strict-transport-security']??'',/max-age=/);
    assert.equal((await request('/api/tenant-contexts')).status,401);
    assert.equal((await request('/api/platform/companies')).status,401);
    assert.equal((await request('/api/auth/sign-up/email',{method:'POST',
      body:{name:'Blocked',email:'unknown@example.test',password}})).status,403);

    identity=new pg.Pool({connectionString:process.env.TEST_IDENTITY_DATABASE_URL,max:2});
    await identity.query('INSERT INTO public."user"(id,name,email,"emailVerified") VALUES($1,$2,$3,true)',
      [userId,'Local production fixture',email]);inserted=true;
    await identity.query('INSERT INTO public.account(id,"accountId","providerId","userId",password,"updatedAt") VALUES($1,$2,$3,$4,$5,now())',
      [randomUUID(),userId,'credential',userId,await hashPassword(password)]);
    const login=await request('/api/auth/sign-in/email',{method:'POST',
      body:{email,password,rememberMe:false},spoofIp:'198.51.100.199'});
    assert.equal(login.status,200,'login through TLS proxy: '+login.status);
    const setCookie=login.headers['set-cookie']??[];
    assert.ok(setCookie.length>0);
    const cookies=setCookie.join('; ');
    assert.match(cookies,/\bSecure\b/i,'HTTPS must create Secure cookies');
    assert.match(cookies,/\bHttpOnly\b/i);
    assert.match(cookies,/SameSite=Lax/i);
    const cookie=setCookie[0].split(';')[0];
    const session=await request('/api/auth/get-session',{cookie});
    assert.equal(session.status,200);
    assert.equal(JSON.parse(session.text)?.user?.email,email);
    const context=await request('/api/tenant-contexts',{cookie});
    assert.equal(context.status,200);
    assert.deepEqual(JSON.parse(context.text).tenants,[],'user with no tenant cannot see another company');
    const hostile=await request('/api/auth/sign-out',{method:'POST',cookie,body:{},originHeader:'https://evil.example'});
    assert.equal(hostile.status,403);
    assert.equal((await request('/api/auth/sign-out',{method:'POST',cookie,body:{}})).status,200);
    const revoked=await request('/api/auth/get-session',{cookie});
    assert.equal(JSON.parse(revoked.text),null);

    worker=spawn(process.execPath,['dist/provisioning/worker.js'],{
      env:{...environment,PROVISION_DATABASE_URL:process.env.TEST_PROVISION_DATABASE_URL,
        PROVISION_WORKER_INTERVAL_MS:'500'},stdio:'ignore'});
    await delay(800);
    assert.equal(worker.exitCode,null,'the separate provision worker must remain alive');
  }finally{
    if(worker){worker.kill('SIGTERM');}
    if(api){api.kill('SIGTERM');}
    if(tls)await new Promise(ok=>tls.close(ok));
    if(identity){if(inserted)await identity.query('DELETE FROM public."user" WHERE id=$1',[userId]).catch(()=>{});await identity.end();}
    await rm(directory,{recursive:true,force:true});
  }
});
