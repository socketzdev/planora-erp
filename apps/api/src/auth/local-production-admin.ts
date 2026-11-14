// First-administrator bootstrap only for a dedicated localhost production-mode
// database. Intentionally distinct from the development helper; never expose an
// HTTP endpoint for this operation.
import {randomUUID} from 'node:crypto';
import {hashPassword} from 'better-auth/crypto';
import {Client} from 'pg';
import {z} from 'zod';

type LocalAccount={name:string;email:string;password:string};

export function validLocalProductionAdminDatabase(urlString:string,mode:string,ack:string):boolean{
  if(mode!=='production'||ack!=='bootstrap-first-admin-in-isolated-localprod')return false;
  try{
    const u=new URL(urlString);
    return ['postgres:','postgresql:'].includes(u.protocol)
      &&['127.0.0.1','localhost','[::1]'].includes(u.hostname)
      &&u.pathname==='/planora_localprod'&&u.username==='planora_migration'
      &&decodeURIComponent(u.password).length>=16
      &&!u.search&&!u.hash;
  }catch{return false;}
}
export async function createLocalProductionAdministrator(
  connectionString:string,input:LocalAccount,mode:string,ack:string
):Promise<void>{
  if(!validLocalProductionAdminDatabase(connectionString,mode,ack))
    throw Error('LOCALPROD_BOOTSTRAP_DENIED');
  const name=input.name.trim(),email=input.email.trim().toLowerCase(),password=input.password;
  if(!name||name.length>80||email.length>254||!z.email().safeParse(email).success
    ||password.length<12||password.length>128
    ||!/[A-Za-z]/.test(password)||!/[0-9]/.test(password))
    throw Error('INVALID_FIRST_ADMIN_INPUT');
  const hash=await hashPassword(password);
  const client=new Client({connectionString,connectionTimeoutMillis:5000});
  await client.connect();
  try{
    await client.query('BEGIN');
    // Prevent concurrent first-admin bootstraps on the same isolated database.
    await client.query('SELECT pg_advisory_xact_lock(18420026)');
    const row=await client.query('SELECT current_user AS role,current_database() AS database');
    if(row.rows[0]?.role!=='planora_migration'||row.rows[0]?.database!=='planora_localprod')
      throw Error('LOCALPROD_DATABASE_MISMATCH');
    const count=await client.query('SELECT count(*)::int AS count FROM public.platform_administrator');
    if(count.rows[0]?.count!==0)throw Error('FIRST_ADMIN_ALREADY_EXISTS');
    await client.query("SELECT set_config('planora.audit_reason',$1,true)",['Bootstrap inicial localhost (operador interativo)']);
    const id=randomUUID();
    await client.query('INSERT INTO public."user"(id,name,email,"emailVerified") VALUES($1,$2,$3,true)',
      [id,name,email]);
    await client.query('INSERT INTO public.account(id,"accountId","providerId","userId",password,"updatedAt") VALUES($1,$2,$3,$2,$4,now())',
      [randomUUID(),id,'credential',hash]);
    await client.query('INSERT INTO public.platform_administrator(user_id) VALUES($1)',[id]);
    await client.query('INSERT INTO public.platform_administrator_role(user_id,role_id) VALUES($1,$2)',
      [id,'platform_admin']);
    await client.query('COMMIT');
  }catch(error){
    await client.query('ROLLBACK').catch(()=>{});
    if(error&&typeof error==='object'&&'code' in error&&error.code==='23505')
      throw Error('FIRST_ADMIN_CONFLICT');
    throw error;
  }finally{await client.end();}
}
