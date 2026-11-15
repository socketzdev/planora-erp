import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react';
const PasskeySettings=lazy(()=>import('./PasskeySettings'));

import { normalizeLoginPhone } from './phone-login.mjs';

type Pending = { id: string; phone: string; confirmed: boolean; expiresAt: string };
type Status = { enabled: boolean; phone: string | null; pending: Pending | null };
type Started = { id: string; url: string; phone: string; expiresInSeconds: number };
type View = 'loading' | 'ready' | 'signed-out' | 'offline';
async function post(path: string, value: object): Promise<Response> {
  return fetch(path,{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(value)});
}
function safeWhatsapp(url: string): string | null {
  try { const value = new URL(url); return value.protocol==='https:' && value.hostname==='wa.me' ? value.href : null; }
  catch { return null; }
}
export default function PhoneVerificationPage() {
  const [view,setView]=useState<View>('loading');
  const [status,setStatus]=useState<Status|null>(null);
  const [phone,setPhone]=useState('');
  const [password,setPassword]=useState('');
  const [link,setLink]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [done,setDone]=useState('');
  async function refresh():Promise<void>{
    try{
      const response=await fetch('/api/phone-verification/status',{credentials:'include',cache:'no-store'});
      if(response.status===401){setView('signed-out');setStatus(null);return;}
      if(!response.ok)throw Error('unavailable');
      const next=await response.json() as Status;
      setStatus(next);setView('ready');
      if(next.phone) setLink(null);
    }catch{setView('offline');}
  }
  useEffect(()=>{
    let active=true;
    const update=async()=>{
      try{
        const response=await fetch('/api/phone-verification/status',{credentials:'include',cache:'no-store'});
        if(!active)return;
        if(response.status===401){setView('signed-out');setStatus(null);return;}
        if(!response.ok)throw Error('unavailable');
        const next=await response.json() as Status;
        if(active){setStatus(next);setView('ready');if(next.phone)setLink(null);}
      }catch{if(active)setView('offline');}
    };
    void update();
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void update();},4000);
    return()=>{active=false;window.clearInterval(timer);};
  },[]);
  async function start(event:FormEvent){
    event.preventDefault();setError('');setDone('');
    const number=normalizeLoginPhone(phone);
    if(!number){setError('Use um número internacional, como +5516999999999.');return;}
    setBusy(true);
    try{
      const response=await post('/api/phone-verification/start',{phone:number,password});
      if(!response.ok)throw Error(response.status===429?'Muitas tentativas. Aguarde quinze minutos.':
        response.status===403?'Senha incorreta ou acesso não autorizado.':
        response.status===409?'Este número não pode ser vinculado ou sua conta já possui celular confirmado.':
        'Não foi possível iniciar a verificação.');
      const started=await response.json() as Started;
      const url=safeWhatsapp(started.url);
      if(!url)throw Error('O link de verificação não é válido.');
      setLink(url);setPassword('');
      await refresh();
    }catch(cause){setError(cause instanceof Error?cause.message:'Não foi possível iniciar a verificação.');}
    finally{setBusy(false);}
  }
  async function complete(action:'finish'|'cancel'){
    const id=status?.pending?.id;
    if(!id)return;
    setBusy(true);setError('');setDone('');
    try{
      const response=await post('/api/phone-verification/'+action,{id});
      if(!response.ok)throw Error(action==='finish'?'A confirmação expirou ou não foi recebida. Tente novamente.':'Não foi possível cancelar.');
      if(action==='finish')setDone('Celular confirmado! Agora você pode entrar usando celular e senha.');
      else setDone('Tentativa cancelada.');
      setLink(null);
      await refresh();
    }catch(cause){setError(cause instanceof Error?cause.message:'Não foi possível concluir.');}
    finally{setBusy(false);}
  }
  const pending=status?.pending;
  return <main className="auth-page single-page"><section className="auth-shell single-card">
    <header className="single-header"><a className="brand" href="/app"><span className="brand-mark">✳</span><span>planora</span></a><a className="back-link" href="/app">Voltar ao painel</a></header>
    <div className="single-content">
      <p className="eyebrow muted">SEGURANÇA DA CONTA</p>
      <h1>Seu celular.<br/>Sua identidade.</h1>
      <p className="description">Vincule seu número pelo WhatsApp oficial do Planora. Nenhuma mensagem será enviada automaticamente: você decide quando enviar.</p>
      {view==='loading' && <p role="status">Consultando sua conta…</p>}
      {view==='signed-out' && <p role="status">Entre na sua conta com o acesso atual para vincular o número. <a href="/login">Fazer login</a></p>}
      {view==='offline' && <p role="alert">Não foi possível consultar o serviço. <Button type="button" onClick={()=>void refresh()} variant="ghost">Tentar novamente</Button></p>}
      {view==='ready' && !status?.enabled && <p role="status">A verificação por WhatsApp ainda não está configurada pelo administrador do servidor.</p>}
      {view==='ready' && status?.phone && <div role="status"><strong>Celular verificado</strong><p>{status.phone}</p><p className="hint">Alterações de número exigem uma conferência independente por segurança.</p></div>}
      {view==='ready' && status?.enabled && !status.phone && <section aria-label="Vincular celular">
        {pending ? <>
          <p className="description">Verificação de {pending.phone}</p>
          <p role="status">{pending.confirmed?'Mensagem confirmada pelo servidor. Conclua a vinculação.':'Aguardando você enviar a mensagem pelo WhatsApp e recebermos a confirmação.'}</p>
          {link && !pending.confirmed && <a className="action" href={link} target="_blank" rel="noopener noreferrer">Abrir WhatsApp e enviar mensagem</a>}
          {!link && !pending.confirmed && <p className="hint">Se você fechou a página antes de enviar, cancele e gere um novo link.</p>}
          <p className="hint">Expira em {new Date(pending.expiresAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}.</p>
          {pending.confirmed && <Button className="action" type="button" disabled={busy} onClick={()=>void complete('finish')} variant="ghost">{busy?'Confirmando…':'Confirmar meu celular'}</Button>}
          <Button type="button" disabled={busy} onClick={()=>void complete('cancel')} variant="ghost">Cancelar e tentar outro número</Button>
        </> : <form onSubmit={start}>
          <Label htmlFor="account-phone">Celular com DDI</Label>
          <div className="input-wrap plain"><Input id="account-phone" type="tel" autoComplete="tel" placeholder="+55 16 99999-9999" value={phone} onChange={event=>setPhone(event.target.value)} required maxLength={32}/></div>
          <Label htmlFor="account-confirm-password">Confirme sua senha atual</Label>
          <div className="input-wrap plain"><Input id="account-confirm-password" type="password" autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)} required maxLength={128}/></div>
          <p className="hint">Esta etapa exige sua conta autenticada e o segundo fator quando aplicável. O código será enviado por você para o WhatsApp oficial do Planora.</p>
          <Button className="action" type="submit" disabled={busy} variant="ghost">{busy?'Preparando…':'Preparar verificação'}</Button>
        </form>}
      </section>}
      {error && <p className="feedback error" role="alert">{error}</p>}
      {done && <p className="feedback" role="status">{done}</p>}
      {view==='ready' && <Suspense fallback={<p role="status">Preparando passkeys…</p>}><PasskeySettings/></Suspense>}
      <p className="hint">Nunca forneça sua senha pelo WhatsApp. O Planora só solicita um texto de verificação temporário.</p>
    </div>
  </section></main>;
}
