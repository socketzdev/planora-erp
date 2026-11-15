import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {useMemo,useState,type FormEvent} from 'react';
import {createTotpQrDataUrl,parseTotpSetup} from './totp-qr.mjs';
import './styles/totp-onboarding.css';

async function post(path:string,body:object){
 return fetch(path,{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
}
export default function PlatformTotpSetup({onConfigured}:{onConfigured:()=>void}){
 const [password,setPassword]=useState('');
 const [uri,setUri]=useState('');
 const [code,setCode]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const setup=useMemo(()=>parseTotpSetup(uri),[uri]);
 const qr=useMemo(()=>{if(!setup)return '';try{return createTotpQrDataUrl(setup.uri);}catch{return '';}},[setup]);
 async function begin(event:FormEvent){
  event.preventDefault();setBusy(true);setError('');
  try{
   let response=await post('/api/auth/two-factor/enable',{password,method:'totp'});
   if(response.status===409)response=await post('/api/auth/two-factor/get-totp-uri',{password});
   if(!response.ok)throw Error(response.status===429?'Muitas tentativas. Tente mais tarde.':
    'Não foi possível configurar. Confira a senha da conta.');
   const data=await response.json() as {totpURI?:string};
   const checked=parseTotpSetup(data.totpURI);
   if(!checked)throw Error('O servidor não retornou uma configuração válida.');
   setUri(checked.uri);setPassword('');
  }catch(cause){setError(cause instanceof Error?cause.message:'Não foi possível iniciar a configuração.');}
  finally{setBusy(false);}
 }
 async function verify(event:FormEvent){
  event.preventDefault();setBusy(true);setError('');
  try{
   const activated=await post('/api/auth/two-factor/verify-totp',{code,trustDevice:false});
   if(!activated.ok)throw Error(activated.status===429?'Muitas tentativas. Tente novamente mais tarde.':
    'Código inválido. Verifique o aplicativo autenticador.');
   setUri('');
   const result=await post('/api/platform/verify-mfa',{code});
   if(!result.ok)throw Error('Autenticador ativado, mas a confirmação do painel falhou. Entre novamente e confirme o código.');
   setCode('');onConfigured();
  }catch(cause){setError(cause instanceof Error?cause.message:'Falha ao confirmar o autenticador.');}
  finally{setBusy(false);}
 }
 return <section className="totp-onboard" aria-label="Configurar autenticação em duas etapas">
  {!setup?<form onSubmit={begin}>
   <p className="description">Ative quando quiser usando Google Authenticator, Microsoft Authenticator ou outro aplicativo TOTP. Informe sua senha para começar.</p>
   <Label htmlFor="totp-enroll-password">Senha atual</Label>
   <div className="input-wrap plain"><Input id="totp-enroll-password" type="password" autoComplete="current-password"
     maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} required/></div>
   <Button className="action" disabled={busy} variant="ghost">{busy?'Preparando…':'Configurar autenticador'}</Button>
  </form>:<form onSubmit={verify}>
   <p className="description">Escaneie com seu aplicativo autenticador. Se estiver no mesmo celular, use a chave manual.</p>
   {qr&&<div className="totp-qr-box"><img src={qr} width={220} height={220}
     alt="QR Code TOTP para configurar o aplicativo autenticador" draggable={false}/></div>}
   <div className="totp-manual-key"><span>CHAVE MANUAL</span><code>{setup.secret}</code>
    <a href={setup.uri}>Abrir aplicativo autenticador</a></div>
   <Label htmlFor="totp-enroll-code">Código de 6 dígitos</Label>
   <div className="input-wrap plain"><Input id="totp-enroll-code" type="text" inputMode="numeric"
    autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required placeholder="000000"
    value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))}/></div>
   <Button className="action" disabled={busy||code.length!==6} variant="ghost">{busy?'Verificando…':'Ativar e confirmar'}</Button>
  </form>}
  {error&&<p className="feedback error" role="alert">{error}</p>}
  <p className="totp-privacy">O QR Code é gerado no próprio navegador, sem compartilhar o segredo com sites de terceiros. Nunca envie essa chave por mensagem.</p>
 </section>;
}
