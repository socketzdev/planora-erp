// Serviço LOCAL opcional: ESC/POS via TCP para impressora da LAN.
// Confirma envio ao socket, NUNCA impressão física. Requer operador conferir papel.
import http from 'node:http';
import net from 'node:net';
import {createHash,timingSafeEqual} from 'node:crypto';
import {mkdir,open,writeFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {renderEscPos,validatePrintRequest} from './planora-escpos.mjs';

export function allowedLanIP(ip){
  if(net.isIP(ip)!==4)return false;
  const p=ip.split('.').map(Number);
  return p[0]===10 || (p[0]===172&&p[1]>=16&&p[1]<=31)
    || (p[0]===192&&p[1]===168) || ip==='127.0.0.1';
}
export function parseConfig(env){
  const target=env.PLANORA_PRINT_TARGET;
  const origin=env.PLANORA_PRINT_ORIGIN;
  const secret=env.PLANORA_PRINT_SECRET;
  const port=Number(env.PLANORA_PRINT_TARGET_PORT??9100);
  const bindPort=Number(env.PLANORA_PRINT_AGENT_PORT??17841);
  const stateDir=env.PLANORA_PRINT_STATE_DIR??path.join(os.homedir(),'.local','state','planora-print-agent');
  if(!allowedLanIP(target??'')||!origin||!/^https?:\/\/[^/]+$/.test(origin)
      ||!secret||secret.length<32||!Number.isInteger(port)||port<1||port>65535
      ||!Number.isInteger(bindPort)||bindPort<1024||bindPort>65535)throw new Error('INVALID_PRINT_CONFIG');
  return {target,port,origin,secret,bindPort,stateDir};
}
const safeEqual=(a,b)=>{
  const left=createHash('sha256').update(a).digest(),right=createHash('sha256').update(b).digest();
  return timingSafeEqual(left,right);
};
export async function sendToPrinter(config,bytes,timeoutMs=8000){
  await new Promise((resolve,reject)=>{
    const socket=net.createConnection({host:config.target,port:config.port});
    let settled=false;
    const done=err=>{if(settled)return;settled=true;socket.destroy();err?reject(err):resolve();};
    socket.setTimeout(timeoutMs,()=>done(new Error('PRINTER_TIMEOUT')));
    socket.once('error',done);
    socket.once('connect',()=>socket.end(bytes,err=>done(err)));
  });
}
export function createPrintAgent(config,{sender=sendToPrinter,bodyTimeoutMs=10000}={}){
  return http.createServer(async(req,res)=>{
    const origin=req.headers.origin;
    const headers={'cache-control':'no-store','vary':'Origin','x-content-type-options':'nosniff'};
    if(origin===config.origin){
      headers['access-control-allow-origin']=config.origin;
      headers['access-control-allow-methods']='POST, OPTIONS';
      headers['access-control-allow-headers']='content-type, x-planora-print-key';
      headers['access-control-allow-private-network']='true';
    }
    const finish=(status,body)=>{res.writeHead(status,{...headers,'content-type':'application/json; charset=utf-8'});res.end(JSON.stringify(body));};
    if(origin!==config.origin)return finish(403,{code:'FORBIDDEN_ORIGIN'});
    if(req.method==='OPTIONS')return finish(204,{});
    if(req.method!=='POST'||req.url!=='/print')return finish(404,{code:'NOT_FOUND'});
    if(typeof req.headers['x-planora-print-key']!=='string'
       || !safeEqual(req.headers['x-planora-print-key'],config.secret))return finish(401,{code:'UNAUTHENTICATED'});
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))return finish(415,{code:'INVALID_CONTENT_TYPE'});
    let size=0,parts=[];
    try{
      // Absolute deadline: even a client that drips bytes indefinitely cannot hold a connection open.
      const deadline=setTimeout(()=>req.destroy(new Error('PRINT_BODY_TIMEOUT')),bodyTimeoutMs);
      try{
        for await(const chunk of req){size+=chunk.length;if(size>65536)return finish(413,{code:'PAYLOAD_TOO_LARGE'});parts.push(chunk);}
      }finally{clearTimeout(deadline);}
      const request=JSON.parse(Buffer.concat(parts).toString('utf8'));
      if(!validatePrintRequest(request))return finish(400,{code:'INVALID_PRINT_REQUEST'});
      const bytes=renderEscPos(request);
      const file=path.join(config.stateDir,request.jobId+'-'+request.attemptId+'.json');
      await mkdir(config.stateDir,{recursive:true,mode:0o700});
      // Reserva DURÁVEL antes do primeiro byte: retry da MESMA tentativa não gera segunda via.
      // Uma tentativa interrompida pode ou não ter saído; o operador decide se reimprime com outro ID.
      let handle;
      try{handle=await open(file,'wx',0o600);}
      catch(error){if(error.code==='EEXIST')return finish(409,{code:'ATTEMPT_ALREADY_USED'});throw error;}
      try{await handle.writeFile(JSON.stringify({jobId:request.jobId,attemptId:request.attemptId,state:'reserved',at:new Date().toISOString()}));await handle.sync();}
      finally{await handle.close();}
      try{
        await sender(config,bytes);
        await writeFile(file,JSON.stringify({jobId:request.jobId,attemptId:request.attemptId,state:'sent_to_socket',at:new Date().toISOString()}),{mode:0o600});
        return finish(200,{state:'sent_to_socket',physicalConfirmed:false});
      }catch{
        await writeFile(file,JSON.stringify({jobId:request.jobId,attemptId:request.attemptId,state:'unknown',at:new Date().toISOString()}),{mode:0o600});
        return finish(502,{code:'UNKNOWN_PRINT_STATUS'});
      }
    }catch{return finish(400,{code:'INVALID_REQUEST'});}
  });
}
if(import.meta.url===new URL('file://'+process.argv[1]).href){
  const config=parseConfig(process.env);
  createPrintAgent(config).listen(config.bindPort,'127.0.0.1',()=>{
    console.log('Planora print agent ligado somente em 127.0.0.1:'+config.bindPort);
    console.log('Destino ESC/POS LAN configurado; CONFIRA O PAPEL antes de confirmar no Planora.');
  });
}
