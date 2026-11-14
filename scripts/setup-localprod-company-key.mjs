// One-time offline local-production signer provisioning. Never for remote databases.
// Writes secrets only to an already existing owner-only API env file, never stdout.
import {randomBytes,randomUUID} from 'node:crypto';
import {appendFile,lstat,readFile} from 'node:fs/promises';
import {isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
// pnpm installs the PostgreSQL driver in the API workspace, not at the repo root.
const pg=createRequire(new URL('../apps/api/package.json',import.meta.url))('pg');

export function localprodMigrationAllowed(env){
  if(env.NODE_ENV!=='production'
    ||env.PLANORA_LOCALPROD_KEY_ACK!=='initialize-new-localhost-company-key')return false;
  try{
    const url=new URL(env.MIGRATION_DATABASE_URL??'');
    return ['postgres:','postgresql:'].includes(url.protocol)
      &&['127.0.0.1','localhost','[::1]'].includes(url.hostname)
      &&url.pathname==='/planora_localprod'&&url.username==='planora_migration'
      &&url.password.length>=16&&!url.search&&!url.hash;
  }catch{return false;}
}
const getSetting=(content,key)=>{
  const values=[...content.matchAll(new RegExp('^[ \\t]*(?:export[ \\t]+)?'+key+'[ \\t]*=[ \\t]*([^\\r\\n]*)','gm'))];
  if(values.length>1)throw Error('DUPLICATE_LOCAL_SETTING_'+key);
  return values[0]?.[1]?.trim();
};

export async function setupLocalprodCompanyKey(env,apiFile){
  if(!localprodMigrationAllowed(env))throw Error('REFUSED_NON_LOCAL_PRODUCTION_DATABASE');
  if(!isAbsolute(apiFile??''))throw Error('ABSOLUTE_API_ENV_FILE_REQUIRED');
  const stat=await lstat(apiFile);
  if(!stat.isFile()||stat.isSymbolicLink()||(stat.mode&0o077)!==0
    ||(process.getuid&&stat.uid!==process.getuid()))
    throw Error('API_ENV_FILE_MUST_BE_PRIVATE_MODE_0600');
  const content=await readFile(apiFile,'utf8');
  const oldId=getSetting(content,'PLATFORM_WRITE_KEY_ID'),oldSecret=getSetting(content,'PLATFORM_WRITE_SECRET');
  if((oldId===undefined)!==(oldSecret===undefined))throw Error('PARTIAL_LOCAL_SIGNING_KEY');
  const db=new pg.Client({connectionString:env.MIGRATION_DATABASE_URL,connectionTimeoutMillis:5000});
  await db.connect();
  try{
    const login=(await db.query('SELECT current_user AS role,current_database() AS database')).rows[0];
    if(login.role!=='planora_migration'||login.database!=='planora_localprod')
      throw Error('DATABASE_ROLE_MISMATCH');
    if(oldId!==undefined){
      if(!/^[0-9a-f-]{36}$/i.test(oldId)||!/^[A-Za-z0-9_-]{43}$/.test(oldSecret))
        throw Error('EXISTING_SIGNING_KEY_INVALID');
      const raw=Buffer.from(oldSecret,'base64url');
      if(raw.length!==32||raw.toString('base64url')!==oldSecret)
        throw Error('EXISTING_SIGNING_KEY_INVALID');
      const valid=await db.query('SELECT enabled FROM public.platform_write_key WHERE id=$1 AND secret=$2',[oldId,raw]);
      if(valid.rows[0]?.enabled!==true)throw Error('EXISTING_SIGNING_KEY_NOT_ACTIVE');
      return 'already_active';
    }
    const active=await db.query('SELECT count(*)::int AS count FROM public.platform_write_key WHERE enabled');
    if(active.rows[0].count!==0)throw Error('EXISTING_SIGNING_KEY_REQUIRES_MANUAL_RECOVERY');
    const id=randomUUID(),secret=randomBytes(32);
    await db.query('INSERT INTO public.platform_write_key(id,secret,enabled) VALUES($1,$2,false)',[id,secret]);
    try{
      await appendFile(apiFile,'\nPLATFORM_WRITE_KEY_ID='+id+
        '\nPLATFORM_WRITE_SECRET='+secret.toString('base64url')+'\n',{mode:0o600});
    }catch(error){
      await db.query('DELETE FROM public.platform_write_key WHERE id=$1 AND enabled=false',[id]).catch(()=>{});
      throw error;
    }
    const activated=await db.query('UPDATE public.platform_write_key SET enabled=true WHERE id=$1 AND secret=$2 AND NOT enabled RETURNING id',[id,secret]);
    if(activated.rowCount!==1)throw Error('SIGNING_KEY_REQUIRES_OPERATOR_RECOVERY');
    return 'created';
  }finally{await db.end();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const status=await setupLocalprodCompanyKey(process.env,process.argv[2]);
    process.stdout.write(status==='created'
      ?'Localhost signing key created and activated without disclosing its value.\n'
      :'Localhost signing key already active.\n');
  }catch(error){
    // Do not expose database driver messages, URLs or file contents.
    const safe=error instanceof Error&&/^[A-Z0-9_]+$/.test(error.message)
      ?error.message:'LOCALPROD_KEY_SETUP_FAILED';
    process.stderr.write(safe+'\n');process.exitCode=1;
  }
}
