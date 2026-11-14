// Safe, offline configuration gate for a single-machine Planora production-mode trial.
// No network, credentials, database writes or privileged operations are performed.
import {pathToFileURL} from 'node:url';

const roles=[
  ['DATABASE_URL','planora_runtime'],
  ['IDENTITY_DATABASE_URL','planora_identity'],
  ['PLATFORM_CONTROL_DATABASE_URL','planora_control']
];
const reserved=new Set(['user','password','host','hostaddr','port','dbname','database','service','options']);
const loopback=new Set(['127.0.0.1','localhost','[::1]']);

export function evaluateLocalProduction(env){
  const checks=[];
  const check=(id,passed)=>checks.push({id,passed:Boolean(passed)});
  const warn=[];
  const isSecret=value=>typeof value==='string'&&Buffer.byteLength(value,'utf8')>=32;
  check('production_mode',env.NODE_ENV==='production');
  check('tls_verification_enabled',env.NODE_TLS_REJECT_UNAUTHORIZED!=='0');
  let publicUrl;
  try{
    publicUrl=new URL(env.BETTER_AUTH_URL??'');
    check('loopback_https_origin',
      publicUrl.protocol==='https:'&&loopback.has(publicUrl.hostname)
      &&publicUrl.origin===env.BETTER_AUTH_URL&&env.WEB_ORIGIN===publicUrl.origin
      &&!publicUrl.username&&!publicUrl.password);
  }catch{check('loopback_https_origin',false);}
  const port=Number(env.PORT);
  check('api_port',/^[0-9]+$/.test(env.PORT??'')&&Number.isInteger(port)
    &&port>=1024&&port<=65535&&port!==Number(publicUrl?.port||443));
  check('trusted_reverse_proxy',env.PLANORA_TRUSTED_PROXY_IP==='127.0.0.1');
  check('auth_secret',isSecret(env.BETTER_AUTH_SECRET));
  check('mfa_secret',isSecret(env.PLATFORM_MFA_SECRET)
    &&env.PLATFORM_MFA_SECRET!==env.BETTER_AUTH_SECRET);
  let writeKey=false;
  try{
    const secret=env.PLATFORM_WRITE_SECRET??'';
    const bytes=Buffer.from(secret,'base64url');
    writeKey=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(env.PLATFORM_WRITE_KEY_ID??'')
      &&/^[A-Za-z0-9_-]{43}$/.test(secret)&&bytes.length===32&&bytes.toString('base64url')===secret;
  }catch{}
  check('admin_write_signing_key',writeKey);
  const dbs=[];
  for(const [key,role] of roles){
    let url=null;
    try{
      url=new URL(env[key]??'');
      if(!['postgres:','postgresql:'].includes(url.protocol)
        ||!loopback.has(url.hostname)||url.pathname!=='/planora_localprod'
        ||url.username!==role||!url.password||url.hash
        ||[...url.searchParams.keys()].some(name=>reserved.has(name.toLowerCase())))url=null;
      if(url)decodeURIComponent(url.password);
    }catch{url=null;}
    check('db_'+role,Boolean(url));
    dbs.push(url);
  }
  if(dbs.every(Boolean)){
    const equivalent=dbs.map(u=>[u.protocol,u.hostname,u.port||'5432',u.pathname,u.search].join('|'));
    check('database_target_consistent',equivalent.every(value=>value===equivalent[0]));
    const secrets=dbs.map(u=>decodeURIComponent(u.password));
    check('database_passwords_distinct',new Set(secrets).size===3
      &&secrets.every(secret=>secret.length>=16));
  }else{
    check('database_target_consistent',false);
    check('database_passwords_distinct',false);
  }
  check('migration_credentials_not_in_api',!env.MIGRATION_DATABASE_URL);
  check('worker_credentials_not_in_api',!env.PROVISION_DATABASE_URL);
  if(!['SMTP_HOST','SMTP_PORT','SMTP_FROM','SMTP_USER','SMTP_PASSWORD'].every(k=>env[k]))
    warn.push('smtp_unconfigured_invites_and_password_reset_unavailable');
  if(!env.GEMINI_API_KEY)warn.push('gemini_disabled');
  return {
    kind:'planora-local-production-preflight',checks,warnings:warn,
    passed:checks.every(item=>item.passed)
  };
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const report=evaluateLocalProduction(process.env);
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
  if(!report.passed)process.exitCode=1;
}
