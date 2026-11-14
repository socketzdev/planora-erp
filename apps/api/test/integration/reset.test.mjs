import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';
import { SMTPServer } from 'smtp-server';

const identityPool=new pg.Pool({connectionString:process.env.TEST_IDENTITY_DATABASE_URL,max:3});
test.after(async()=>{await identityPool.end();});

const databaseUrl=process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error('TEST_DATABASE_URL é obrigatória.');
const parsed=new URL(databaseUrl);
if (!['postgres:','postgresql:'].includes(parsed.protocol)||parsed.pathname!=='/planora_test'||!['127.0.0.1','localhost','[::1]'].includes(parsed.hostname)||parsed.username!=='planora_runtime'||parsed.search||parsed.hash) throw new Error('Teste exige banco local isolado planora_test.');

test('link SMTP real é de uso único e revoga sessão anterior', async () => {
  const temp=await mkdtemp(join(tmpdir(),'planora-smtp-')); const key=join(temp,'key.pem'); const cert=join(temp,'cert.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-keyout',key,'-out',cert,'-days','1','-nodes','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost'],{stdio:'ignore'});
  let message='';
  const smtp=new SMTPServer({secure:false,key:await readFile(key),cert:await readFile(cert),onAuth(_auth,_session,callback){callback(null,{user:'test'});},onData(stream,_session,callback){stream.on('data',chunk=>{message+=chunk.toString();});stream.on('end',()=>callback());}});
  await new Promise((resolve,reject)=>{smtp.once('error',reject);smtp.listen(19881,'127.0.0.1',resolve);});
  const client=new pg.Client({connectionString:databaseUrl}); await client.connect();
  await identityPool.query('DELETE FROM public."rateLimit"');
  const id=randomUUID(), email=`reset-${id}@example.test`, password='Senha-antiga-583';
  await identityPool.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)',[id,'Teste',email]);
  await identityPool.query('INSERT INTO public.account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())',[randomUUID(),id,'credential',id,await hashPassword(password)]);
  const env={...process.env,PORT:'19882',DATABASE_URL:databaseUrl,BETTER_AUTH_URL:'http://127.0.0.1:19882',WEB_ORIGIN:'http://127.0.0.1:5173',BETTER_AUTH_SECRET:'test-only-secret-at-least-thirty-two-characters',SMTP_HOST:'localhost',SMTP_PORT:'19881',SMTP_FROM:'test@example.test',SMTP_USER:'test',SMTP_PASSWORD:'test',NODE_EXTRA_CA_CERTS:cert};
  const child=spawn(process.execPath,['dist/main.js'],{env,stdio:'ignore'});
  const call=(path,body,cookie)=>fetch('http://127.0.0.1:19882'+path,{method:body?'POST':'GET',headers:{origin:'http://127.0.0.1:5173','content-type':'application/json',...(cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
  try {
    let ready; for(let i=0;i<80;i++){if(child.exitCode!==null)throw new Error('API não iniciou');try{ready=await call('/health');break;}catch{await delay(100);}}
    assert.equal(ready?.status,200);
    const login=await call('/api/auth/sign-in/email',{email,password}); assert.equal(login.status,200,await login.clone().text()); const cookie=login.headers.get('set-cookie')?.split(';')[0]; assert.ok(cookie);
    const reset=await call('/api/auth/request-password-reset',{email,redirectTo:'http://127.0.0.1:5173/redefinir-senha'}); assert.equal(reset.status,200,await reset.clone().text());
    const unfolded=message.replace(/=\r?\n/g,'');
    const match=unfolded.match(/http:\/\/127\.0\.0\.1:19882\/api\/auth\/reset-password\/([^?\s]+)/); assert.ok(match,`Link de reset deve chegar no SMTP de teste (bytes: ${message.length}, rota: ${message.includes('reset-password')})`);
    const token=match[1]; const changed=await call('/api/auth/reset-password',{token,newPassword:'Nova-senha-685'}); assert.equal(changed.status,200,await changed.clone().text());
    assert.equal(await (await call('/api/auth/get-session',null,cookie)).json(),null);
    assert.notEqual((await call('/api/auth/reset-password',{token,newPassword:'Outra-senha-123'})).status,200);
    assert.notEqual((await call('/api/auth/sign-in/email',{email,password})).status,200);
    assert.equal((await call('/api/auth/sign-in/email',{email,password:'Nova-senha-685'})).status,200);
  } finally { child.kill(); await identityPool.query('DELETE FROM public."user" WHERE id=$1',[id]); await client.end(); await new Promise(resolve=>smtp.close(resolve)); await rm(temp,{recursive:true,force:true}); }
});
