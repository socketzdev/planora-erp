import { createHmac } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import { normalizePhoneIdentifier } from './phone-login';

function respond(res:ServerResponse,status:number,body:object,extra:Record<string,string>={}):void {
  res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff',...extra});
  res.end(JSON.stringify(body));
}

export async function guardLoginAttempt(req:IncomingMessage,res:ServerResponse,pool:Pool,secret:string,webOrigin:string):Promise<boolean> {
  if (req.method!=='POST') return true;
  if (req.headers.origin && req.headers.origin!==webOrigin) { respond(res,403,{message:'Origem não autorizada.'});return false; }
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) { respond(res,415,{message:'Formato inválido.'});return false; }
  let input:unknown;
  try {input=JSON.parse((req as IncomingMessage & {body:string}).body) as unknown;} catch {return true;}
  if (!input || typeof input!=='object') return true;
  let subject: string | null=null;
  if ('phoneNumber' in input) subject=normalizePhoneIdentifier(input.phoneNumber);
  else if ('email' in input && typeof input.email==='string') subject=input.email.toLowerCase();
  if (!subject) return true;
  const key=createHmac('sha256',secret).update('planora.login.account\0').update(subject).digest('hex');
  try {
    const result=await pool.query<{is_allowed:boolean;retry_seconds:number}>('SELECT * FROM public.record_login_attempt($1)',[key]);
    const row=result.rows[0];
    if (!row || typeof row.is_allowed!=='boolean' || !Number.isInteger(row.retry_seconds)) throw new Error('Limite indisponível.');
    if (!row.is_allowed) {respond(res,429,{message:'Muitas tentativas. Aguarde e tente novamente.'},{'retry-after':String(row.retry_seconds)});return false;}
    return true;
  } catch {respond(res,503,{message:'Serviço de autenticação indisponível.'});return false;}
}
