import { Button } from "@/components/ui/button";
import { useEffect, useRef, useState } from 'react';

type Session={id:string;createdAt:string;expiresAt:string;userAgent?:string | null};
function date(value:string):string {
  const parsed=new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'Não informada' : parsed.toLocaleString('pt-BR',{dateStyle:'medium',timeStyle:'short'});
}

export default function PlatformSessions({viewerId,onAccessChange}:{viewerId:string;onAccessChange:()=>void}) {
  const [sessions,setSessions]=useState<Session[] | null>(null);
  const [current,setCurrent]=useState('');
  const [revision,setRevision]=useState(0);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [confirm,setConfirm]=useState<string | null>(null);
  const [busy,setBusy]=useState(false);
  const action=useRef<AbortController | null>(null);
  const accessChange=useRef(onAccessChange);accessChange.current=onAccessChange;
  useEffect(()=>()=>{action.current?.abort();action.current=null;},[viewerId]);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');
    void (async()=>{
      try {
        const [listResponse,currentResponse]=await Promise.all([
          fetch('/api/auth/list-sessions',{credentials:'include',signal:controller.signal}),
          fetch('/api/auth/get-session',{credentials:'include',signal:controller.signal}),
        ]);
        if (controller.signal.aborted) return;
        if (listResponse.status===401 || currentResponse.status===401) {accessChange.current();return;}
        if (listResponse.status===403) {setError('Para consultar suas sessões, entre novamente na sua conta.');return;}
        if (!listResponse.ok || !currentResponse.ok) throw new Error('indisponível');
        const list:unknown=await listResponse.json(),currentData:unknown=await currentResponse.json();
        if (controller.signal.aborted) return;
        if (!currentData || typeof currentData!=='object' || !('session' in currentData) || !currentData.session || typeof currentData.session!=='object' || !('id' in currentData.session) || typeof currentData.session.id!=='string') {accessChange.current();return;}
        if (!Array.isArray(list) || !list.every(item=>item && typeof item==='object' && typeof item.id==='string' && typeof item.createdAt==='string' && typeof item.expiresAt==='string' && !Object.hasOwn(item,'token'))) throw new Error('resposta inválida');
        setCurrent(currentData.session.id);setSessions(list as Session[]);
      } catch (cause) {if (!(cause instanceof DOMException && cause.name==='AbortError')) setError('Não foi possível carregar suas sessões. Tente novamente.');}
      finally {if (!controller.signal.aborted) setLoading(false);}
    })();
    return ()=>controller.abort();
  },[revision,viewerId]);
  async function revoke(id:string) {
    if (action.current) return;
    const controller=new AbortController();action.current=controller;setBusy(true);setError('');setMessage('');
    try {
      const response=await fetch(`/api/platform/sessions/${encodeURIComponent(id)}/revoke`,{method:'POST',credentials:'include',headers:{'content-type':'application/json','x-planora-actor':viewerId},body:'{}',signal:controller.signal});
      if (controller.signal.aborted) return;
      if ([401,403,428].includes(response.status)) {accessChange.current();return;}
      if (response.status===404) {setConfirm(null);setError('Essa sessão já não está disponível. Atualize a lista.');return;}
      if (response.status===409) {setError('Outra alteração está em andamento. Aguarde e tente novamente.');return;}
      if (!response.ok) throw new Error('indisponível');
      const result:unknown=await response.json();
      if (controller.signal.aborted) return;
      if (!result || typeof result!=='object' || !('current' in result) || typeof result.current!=='boolean') throw new Error('resposta inválida');
      if (result.current) {window.location.assign('/login');return;}
      setConfirm(null);setMessage('Sessão encerrada.');setRevision(value=>value+1);
    } catch (cause) {if (!(cause instanceof DOMException && cause.name==='AbortError')) setError('Não foi possível confirmar o encerramento. Atualize a lista e tente novamente.');}
    finally {if (!controller.signal.aborted) setBusy(false);if (action.current===controller) action.current=null;}
  }
  return <>
    <div className="platform-intro"><div><p className="platform-eyebrow">SEGURANÇA DA CONTA</p><h1>Suas sessões</h1><p>Confira onde sua conta está conectada e encerre acessos que não reconhece.</p></div><Button className="company-secondary-button" type="button" onClick={()=>setRevision(value=>value+1)} disabled={loading || busy} variant="ghost">Atualizar</Button></div>
    {message && <p className="company-form-notice" role="status">{message}</p>}
    {error && <p className="platform-error" role="alert">{error}</p>}
    {loading ? <div className="platform-empty-state" role="status">Carregando sessões…</div> : sessions?.length ? <div className="platform-session-list">{sessions.map(session=><article className="platform-session-card" key={session.id}>
      <div><div className="platform-session-heading"><h2>{session.id===current ? 'Este dispositivo' : 'Outro dispositivo'}</h2>{session.id===current && <span className="company-status is-active">Sessão atual</span>}</div><p className="platform-session-agent">{session.userAgent?.slice(0,160) || 'Dispositivo não identificado'}</p><p>Criada em {date(session.createdAt)} · Expira em {date(session.expiresAt)}</p></div>
      {confirm===session.id ? <div className="platform-session-confirm"><span>{session.id===current ? 'Você será desconectado deste dispositivo.' : 'Este acesso será encerrado.'}</span><div><Button className="company-secondary-button" type="button" onClick={()=>setConfirm(null)} disabled={busy} variant="ghost">Cancelar</Button><Button className="company-primary-button" type="button" onClick={()=>void revoke(session.id)} disabled={busy} variant="ghost">{busy?'Encerrando…':'Confirmar encerramento'}</Button></div></div> : <Button className="company-secondary-button" type="button" onClick={()=>setConfirm(session.id)} disabled={busy} variant="ghost">Encerrar sessão</Button>}
    </article>)}</div> : !error && <div className="platform-empty-state">Nenhuma sessão ativa encontrada.</div>}
    <p className="platform-caption">As informações de dispositivo são fornecidas pelo navegador e podem não identificá-lo com precisão.</p>
  </>;
}
