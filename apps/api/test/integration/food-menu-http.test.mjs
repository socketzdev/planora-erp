import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';

const runtimeUrl=process.env.TEST_DATABASE_URL,migrationUrl=process.env.TEST_MIGRATION_DATABASE_URL;
for(const [value,username] of [[runtimeUrl,'planora_runtime'],[migrationUrl,'planora_migration']]){
 const url=new URL(value);
 if(!['postgres:','postgresql:'].includes(url.protocol)||url.pathname!=='/planora_test'
   ||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username!==username
   ||url.search||url.hash)throw Error('Teste HTTP exige banco PostgreSQL local isolado planora_test.');
}

test('HTTP cardápio QR: opt-in, dados mínimos, paginação limitada, origem e revogação',async()=>{
 const port=19927,host='http://127.0.0.1:'+port,origin='http://127.0.0.1:5173';
 const owner=new pg.Client({connectionString:migrationUrl});
 const tenant=randomUUID(),company=randomUUID(),branch=randomUUID(),publicId=randomUUID(),nextId=randomUUID();
 const api='/api/public/food-menu/';
 const config='/api/tenant-contexts/'+tenant+'/companies/'+company+'/branches/'+branch+'/food/public-menu';
 const env={...process.env,PORT:String(port),DATABASE_URL:runtimeUrl,
  BETTER_AUTH_URL:host,WEB_ORIGIN:origin,BETTER_AUTH_SECRET:'test-only-secret-at-least-thirty-two-characters'};
 delete env.SMTP_HOST;delete env.GOOGLE_CLIENT_ID;delete env.GOOGLE_CLIENT_SECRET;
 let child;
 const call=(url,opts={})=>fetch(host+url,{redirect:'error',...opts});
 await owner.connect();
 try{
  await owner.query('INSERT INTO public.tenant(id,name) VALUES($1,$2)',[tenant,'Tenant QR HTTP']);
  await owner.query('INSERT INTO public.company(tenant_id,id,name) VALUES($1,$2,$3)',[tenant,company,'Pizzaria 123']);
  await owner.query('INSERT INTO public.branch(tenant_id,company_id,id,name) VALUES($1,$2,$3,$4)',[tenant,company,branch,'Unidade Centro']);
  await owner.query("INSERT INTO public.company_profile(tenant_id,company_id,email,country,timezone,currency,locale,ecosystem_id,segment_name) VALUES($1,$2,'qr@example.test','BR','America/Sao_Paulo','BRL','pt-BR','food','Pizzarias')",[tenant,company]);
  await owner.query('INSERT INTO public.food_public_menu(tenant_id,company_id,branch_id,public_id) VALUES($1,$2,$3,$4)',[tenant,company,branch,publicId]);
  await owner.query("INSERT INTO public.food_product(tenant_id,company_id,branch_id,name,description,category,price_cents,created_by,request_key) VALUES($1,$2,$3,'Pizza da casa','Grande','Pizzas',5990,'fixture',gen_random_uuid())",
   [tenant,company,branch]);
  child=spawn(process.execPath,['dist/main.js'],{env,stdio:'ignore'});
  let ready=false;
  for(let i=0;i<100;i++){
   if(child.exitCode!==null)throw Error('API não iniciou');
   try{const response=await call('/health');if(response.ok){ready=true;break;}}catch{}
   await delay(100);
  }
  assert.equal(ready,true,'API deve iniciar para teste HTTP real');
  assert.equal((await call(api+'invalid')).status,404);
  assert.equal((await call(api+publicId)).status,404,'QR deve iniciar desativado');
  assert.equal((await call(config)).status,401,'controle do QR requer sessão');
  assert.equal((await call(config,{method:'POST',headers:{origin:'https://evil.example','content-type':'application/json'},body:'{"action":"enable"}'})).status,403,
   'origem adversária nunca autoriza publicar');
  assert.equal((await call(config,{method:'POST',headers:{origin,'content-type':'application/json'},body:'{"action":"enable"}'})).status,401,
   'mesmo com origem correta publicar requer sessão autenticada');
  await owner.query('UPDATE public.food_public_menu SET enabled=true WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3',[tenant,company,branch]);
  const published=await call(api+publicId);
  assert.equal(published.status,200);
  assert.equal(published.headers.get('cache-control'),'no-store');
  const menu=await published.json();
  assert.equal(menu.companyName,'Pizzaria 123');
  assert.equal(menu.branchName,'Unidade Centro');
  assert.equal(menu.orderingEnabled,false);
  assert.deepEqual(menu.products,[{name:'Pizza da casa',description:'Grande',category:'Pizzas',priceCents:5990}]);
  const text=JSON.stringify(menu);
  for(const forbidden of ['tenantId','companyId','branchId','createdBy','requestKey','registeredBy','token_hash'])
   assert.equal(text.includes(forbidden),false,'não pode expor '+forbidden);

  // A vitrine pública deve sempre respeitar o limite de 200 produtos.
  await owner.query(`INSERT INTO public.food_product(tenant_id,company_id,branch_id,name,description,category,price_cents,created_by,request_key)
    SELECT $1,$2,$3,'Produto '||i,'','Outros',100+i,'fixture',gen_random_uuid()
    FROM generate_series(1,205) AS i`,[tenant,company,branch]);
  const limited=await (await call(api+publicId)).json();
  assert.equal(limited.products.length,200);
  assert.ok(limited.products.every(p=>Object.keys(p).sort().join(',')==='category,description,name,priceCents'));

  await owner.query('UPDATE public.food_public_menu SET public_id=$1 WHERE tenant_id=$2 AND company_id=$3 AND branch_id=$4',
   [nextId,tenant,company,branch]);
  assert.equal((await call(api+publicId)).status,404,'link antigo não pode continuar público');
  assert.equal((await call(api+nextId)).status,200,'novo link é válido sem login');
  await owner.query('UPDATE public.food_public_menu SET enabled=false WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3',
   [tenant,company,branch]);
  assert.equal((await call(api+nextId)).status,404,'desligar o QR revoga acesso público');
 }finally{
  child?.kill();
  await owner.query('DELETE FROM public.tenant WHERE id=$1',[tenant]).catch(()=>{});
  await owner.end();
 }
});
