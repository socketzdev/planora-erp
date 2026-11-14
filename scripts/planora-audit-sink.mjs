// Deploy on a separate host with its own encrypted filesystem and WORM replication.
// A local file is append-only at the API level; OS administrators can still remove it.
import https from 'node:https';
import {readFile,mkdir,open} from 'node:fs/promises';
import path from 'node:path';
import {verifyAudit,sha256} from './planora-audit-format.mjs';

export function auditSinkConfig(env){
 const port=Number(env.PLANORA_AUDIT_PORT??17849);
 const host=env.PLANORA_AUDIT_HOST??'127.0.0.1';
 const root=env.PLANORA_AUDIT_DIR??'';
 const key=env.PLANORA_AUDIT_TLS_KEY??'',cert=env.PLANORA_AUDIT_TLS_CERT??'',secret=env.PLANORA_AUDIT_SECRET??'';
 if(!Number.isInteger(port)||port<1024||port>65535||!['127.0.0.1','0.0.0.0'].includes(host)
  ||!path.isAbsolute(root)||root==='/'||!path.isAbsolute(key)||!path.isAbsolute(cert)||Buffer.byteLength(secret)<32)
  throw Error('INVALID_AUDIT_SINK_CONFIG');
 return {port,host,root,key,cert,secret};
}
export async function acceptAuditBody(config,raw,signature){
 const {event,digest}=verifyAudit(config.secret,raw,signature);
 const filepath=path.join(config.root,event.eventId+'.json');
 await mkdir(config.root,{recursive:true,mode:0o700});
 let handle;
 try{
  handle=await open(filepath,'wx',0o600);
 }catch(error){
  if(error?.code==='EEXIST'){
   const existing=await readFile(filepath,'utf8');
   if(sha256(existing)===digest)return {digest,alreadyStored:true};
   throw Error('AUDIT_EVENT_CONFLICT');
  }
  throw error;
 }
 try{await handle.writeFile(raw);await handle.sync();}
 finally{await handle.close();}
 return {digest,alreadyStored:false};
}
export async function createAuditSink(config){
 const key=await readFile(config.key),cert=await readFile(config.cert);
 return https.createServer({key,cert},async(req,res)=>{
  const finish=(status,data)=>{
   if(res.headersSent||res.destroyed)return;
   res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});
   res.end(JSON.stringify(data));
  };
  if(req.method!=='POST'||req.url!=='/v1/security-audit')return finish(404,{code:'NOT_FOUND'});
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))
    return finish(415,{code:'INVALID_CONTENT_TYPE'});
  let size=0;const chunks=[];
  const deadline=setTimeout(()=>req.destroy(),6000);
  try{
   for await(const chunk of req){
    size+=chunk.length;if(size>4096)return finish(413,{code:'PAYLOAD_TOO_LARGE'});
    chunks.push(chunk);
   }
   const raw=Buffer.concat(chunks).toString('utf8');
   const receipt=await acceptAuditBody(config,raw,req.headers['x-planora-audit-hmac']);
   return finish(200,receipt);
  }catch{return finish(403,{code:'AUDIT_DENIED'});}
  finally{clearTimeout(deadline);}
 });
}
if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){
 try{
  const config=auditSinkConfig(process.env);
  const server=await createAuditSink(config);
  server.listen(config.port,config.host,()=>process.stdout.write('Security audit sink active (separate host required)\n'));
 }catch(error){process.stderr.write((error instanceof Error?error.message:'AUDIT_ERROR')+'\n');process.exitCode=1;}
}
