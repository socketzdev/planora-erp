import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {useEffect,useRef,useState} from 'react';
import {Icon} from './PlatformNavigation';
import {exportOperationsCsv,getPlatformOperations,PlatformOperationsError,type PlatformJob,type PlatformJobState,type PlatformOperationsSnapshot} from './platform-operations.mjs';
import {prepareProvisionRetry,finishProvisionRetry} from './provision-retry.mjs';
import {safePlatformRefresh} from './platform-auto-refresh.mjs';

const labels:Record<PlatformJobState,string>={
  queued:'Na fila',running:'Processando',retry_wait:'Nova tentativa agendada',
  blocked:'Aguardando requisitos',failed:'Falhou',completed:'Concluído'
};
const notes:Record<string,string>={
  OWNER_AND_PLAN_REQUIRED:'Aguardando responsável e plano comercial',
  PLAN_REQUIRED:'Aguardando definição de plano comercial',
  REGISTRATION_INVALID:'Verificação cadastral não concluída',
  LEASE_EXPIRED:'A execução anterior expirou; será retomada',
  LEASE_EXHAUSTED:'Tentativas esgotadas; precisa de revisão'
};
const stepLabels:Record<string,string>={validate:'Validação',owner:'Responsável',plan:'Plano',activate:'Ativação'};
const eventLabels:Record<string,string>={
  queued:'Empresa enviada à fila',claimed:'Worker iniciou a preparação',
  retry_scheduled:'Nova execução agendada',blocked:'Etapas pendentes detectadas',
  failed:'Falha registrada',retry_requested:'Operador solicitou nova tentativa',
};
const number=(value:number)=>new Intl.NumberFormat('pt-BR').format(value);
function time(value:string):string {
  const parsed=new Date(value);
  return Number.isNaN(parsed.getTime())?'Não informado':parsed.toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
}
type Filter='all'|'attention'|'running'|'completed';
function filterJobs(jobs:PlatformJob[],filter:Filter,search:string):PlatformJob[]{
  const q=search.trim().toLocaleLowerCase('pt-BR');
  return jobs.filter(job=>{
    const stateMatches=filter==='all'
      ||filter==='attention'&&['failed','blocked','retry_wait'].includes(job.state)
      ||filter==='running'&&['running','queued'].includes(job.state)
      ||filter==='completed'&&job.state==='completed';
    return stateMatches&&(!q||[job.companyName,job.state,job.lastErrorCode??'',job.blockedReason??'']
      .some(value=>value.toLocaleLowerCase('pt-BR').includes(q)));
  });
}
function summaryCards(summary:PlatformOperationsSnapshot['summary']){
  return [
    {label:'Empresas',value:summary.companies,detail:'Cadastradas na plataforma',icon:'building' as const},
    {label:'Em preparação',value:summary.queued+summary.running+summary.retryWait,detail:'Na fila, em andamento ou reagendadas',icon:'activity' as const},
    {label:'Requerem atenção',value:summary.failed+summary.blocked,detail:'Falhas e requisitos pendentes',icon:'shield' as const},
    {label:'Preparações concluídas',value:summary.completed,detail:'Etapas concluídas na fila',icon:'grid' as const},
  ];
}

export default function PlatformOperations({viewerId,onAccessChange,canViewDetails,canRetry}:{
  viewerId:string;onAccessChange:()=>void;canViewDetails:boolean;canRetry:boolean;
}){
  const [snapshot,setSnapshot]=useState<PlatformOperationsSnapshot|null>(null);
  const [busy,setBusy]=useState(false);
  const [refreshing,setRefreshing]=useState(true);
  const [auto,setAuto]=useState(true);
  const [revision,setRevision]=useState(0);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [filter,setFilter]=useState<Filter>('all');
  const [search,setSearch]=useState('');
  const [confirm,setConfirm]=useState<PlatformJob|null>(null);
  const [retryFeedback,setRetryFeedback]=useState<{tenantId:string;kind:'completed'|'pending'}|null>(null);
  const action=useRef<AbortController|null>(null);
  const confirmDialogRef=useRef<HTMLElement|null>(null);
  const busyRef=useRef(false);
  busyRef.current=busy;
  const refreshInFlight=useRef(true);
  const [updatedAt,setUpdatedAt]=useState<number|null>(null);
  const accessChange=useRef(onAccessChange);accessChange.current=onAccessChange;

  useEffect(()=>{
    const controller=new AbortController();
    refreshInFlight.current=true;
    setRefreshing(true);
    void (async()=>{
      try {
        const data=await getPlatformOperations(fetch,controller.signal,100);
        if (!controller.signal.aborted) {
          setSnapshot(data);
          setUpdatedAt(Date.now());
          setError('');
        }
      } catch(reason) {
        if(controller.signal.aborted) return;
        if(reason instanceof PlatformOperationsError&&[401,403,428].includes(reason.status)){
          setSnapshot(null);accessChange.current();return;
        }
        setError('Não foi possível atualizar os dados da operação. Verifique a conexão e tente novamente.');
      } finally {
        if(!controller.signal.aborted){setRefreshing(false);refreshInFlight.current=false;}
      }
    })();
    return ()=>{controller.abort();refreshInFlight.current=false;};
  },[viewerId,revision]);

  useEffect(()=>{
    if(!auto)return;
    // The request lock is synchronous, so focus + visibility + timer cannot
    // start overlapping snapshots or abort an in-flight fetch unnecessarily.
    let lastTriggered=Date.now();
    const refresh=()=>{
      if(Date.now()-lastTriggered<5000)return;
      safePlatformRefresh(()=>{
        lastTriggered=Date.now();
        setRevision(value=>value+1);
      },{
        visible:document.visibilityState==='visible',
        online:navigator.onLine,
        inFlight:refreshInFlight.current,
        writing:Boolean(action.current)
      });
    };
    const timer=window.setInterval(refresh,45000);
    window.addEventListener('focus',refresh);
    window.addEventListener('online',refresh);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      window.clearInterval(timer);
      window.removeEventListener('focus',refresh);
      window.removeEventListener('online',refresh);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[auto]);

  useEffect(()=>()=>{action.current?.abort();action.current=null;},[viewerId]);

  // The retry confirmation is modal: Tab stays inside and focus is restored.
  // Escape is intentionally disabled during the in-flight write.
  useEffect(()=>{
    if(!confirm)return;
    const previous=document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const originalOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    confirmDialogRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const handleKey=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){
        if(busyRef.current)return;
        event.preventDefault();
        setConfirm(null);
        return;
      }
      if(event.key!=='Tab'||!confirmDialogRef.current)return;
      const items=Array.from(confirmDialogRef.current.querySelectorAll<HTMLElement>(
        'button:not(:disabled),a[href],input:not(:disabled)'
      )).filter(item=>item.getClientRects().length>0);
      if(!items.length)return;
      if(event.shiftKey&&document.activeElement===items[0]){
        event.preventDefault();items[items.length-1].focus();
      }else if(!event.shiftKey&&document.activeElement===items[items.length-1]){
        event.preventDefault();items[0].focus();
      }
    };
    document.addEventListener('keydown',handleKey,true);
    return()=>{
      document.removeEventListener('keydown',handleKey,true);
      document.body.style.overflow=originalOverflow;
      previous?.focus();
    };
  },[Boolean(confirm)]);

  async function retry(job:PlatformJob,startNew=false){
    if(action.current)return;
    const controller=new AbortController();action.current=controller;
    setBusy(true);setError('');setMessage('');setRetryFeedback(null);
    try {
      const key=`planora.company.provision.${job.tenantId}.${job.companyId}:actor:${encodeURIComponent(viewerId)}`;
      const attempt=await prepareProvisionRetry(sessionStorage,localStorage,key,viewerId,navigator.locks,startNew);
      if(controller.signal.aborted)return;
      if(attempt.kind==='completed') {
        setRetryFeedback({tenantId:job.tenantId,kind:'completed'});
        setMessage('Uma tentativa anterior já foi confirmada. Confira a situação antes de pedir outra.');
        return;
      }
      if(attempt.kind==='pending'){
        setRetryFeedback({tenantId:job.tenantId,kind:'pending'});
        setError('Existe uma solicitação pendente sem confirmação. Abra os detalhes da empresa para reconciliá-la.');
        return;
      }
      if(attempt.kind!=='ready')throw new Error('Não foi possível preparar a tentativa.');
      const response=await fetch(`/api/platform/companies/${encodeURIComponent(job.tenantId)}/${encodeURIComponent(job.companyId)}/provision-retry`,{
        method:'POST',credentials:'include',cache:'no-store',
        headers:{'content-type':'application/json','x-planora-actor':viewerId,'idempotency-key':attempt.key},
        body:'{}',signal:controller.signal,
      });
      if(controller.signal.aborted)return;
      if([401,403,428].includes(response.status)){accessChange.current();return;}
      if(response.status===409){setError('O estado da empresa mudou. A tentativa permaneceu guardada para conciliação segura; abra a empresa e confira o resultado antes de reenviar.');setRetryFeedback({tenantId:job.tenantId,kind:'pending'});setRevision(value=>value+1);return;}
      const result:unknown=await response.json();
      if(!response.ok||!result||typeof result!=='object'||!('result' in result)||result.result!=='accepted')
        throw new Error('Reprocessamento indisponível.');
      if(!await finishProvisionRetry(sessionStorage,localStorage,key,viewerId,navigator.locks,attempt.key,'accepted'))
        throw new Error('Confirmação local indisponível.');
      if(controller.signal.aborted)return;
      setMessage('Tentativa aceita e registrada. O worker de provisionamento processará a fila quando estiver ativo.');
      setConfirm(null);setRevision(value=>value+1);
    } catch(cause){
      if(!(cause instanceof DOMException&&cause.name==='AbortError'))setError('Não foi possível registrar a tentativa. Consulte a empresa antes de reenviar.');
    } finally {
      if(!controller.signal.aborted)setBusy(false);
      if(action.current===controller)action.current=null;
    }
  }

  function download(rows:PlatformJob[]){
    const blob=new Blob([exportOperationsCsv(rows)],{type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=url;link.download='planora-operacoes-export.csv';link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1500);
  }

  const visible=filterJobs(snapshot?.jobs??[],filter,search);
  const summary=snapshot?.summary;
  return <>
    <header className="platform-intro platform-ops-heading">
      <div><p className="platform-eyebrow">OPERAÇÕES DA PLATAFORMA</p><h1>Centro de operações</h1>
        <p>Preparação das empresas em tempo quase real, alertas e controle das tentativas do sistema.</p></div>
      <div className="platform-ops-heading-actions">
        <Label className="platform-ops-auto"><input type="checkbox" checked={auto} onChange={event=>setAuto(event.target.checked)}/>
          Atualizar automaticamente</Label>
        <Button type="button" className="company-secondary-button" onClick={()=>setRevision(value=>value+1)} disabled={refreshing || busy} variant="ghost">
          <Icon name="activity"/>{refreshing?'Atualizando…':'Atualizar'}
        </Button>
      </div>
    </header>
    {message&&<div className="platform-ops-feedback" role="status">{message}</div>}
    {error&&<div className="platform-ops-error" role="alert">{error} <Button type="button" onClick={()=>setRevision(value=>value+1)} variant="ghost">Tentar novamente</Button></div>}
    {summary&&<section className="platform-ops-metrics" aria-label="Indicadores do provisionamento">
      {summaryCards(summary).map((card,index)=><article key={card.label} className={`platform-ops-metric${index===2&&card.value>0?' is-attention':''}`}>
        <div className="platform-ops-metric-top"><span>{card.label}</span><span className="platform-ops-metric-icon"><Icon name={card.icon}/></span></div>
        <strong>{number(card.value)}</strong><small>{card.detail}</small>
      </article>)}
    </section>}
    {snapshot&&<section className="platform-ops-strip" aria-label="Estados da automação">
      <div><span className="platform-ops-dot is-running"/><strong>{number(summary?.running??0)}</strong><small>Executando</small></div>
      <div><span className="platform-ops-dot is-queued"/><strong>{number(summary?.queued??0)}</strong><small>Na fila</small></div>
      <div><span className="platform-ops-dot is-retry_wait"/><strong>{number(summary?.retryWait??0)}</strong><small>Reagendadas</small></div>
      <div><span className="platform-ops-dot is-blocked"/><strong>{number(summary?.blocked??0)}</strong><small>Bloqueadas</small></div>
      <div><span className="platform-ops-dot is-failed"/><strong>{number(summary?.failed??0)}</strong><small>Falhas</small></div>
    </section>}
    <section className="platform-ops-board">
      <div className="platform-ops-board-head">
        <div><span className="platform-eyebrow">WORKFLOW AUTOMATIZADO</span><h2>Fila de provisionamento</h2>
          <p>Eventos reais do banco. As empresas com falha ou pendência aparecem primeiro.</p></div>
        <div className="platform-ops-controls">
          <Label className="platform-ops-search"><Icon name="search"/><span className="sr-only">Buscar empresa, estado ou erro</span>
            <Input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Buscar empresas…" maxLength={100}/></Label>
          <Button className="company-secondary-button" type="button" disabled={!visible.length}
            onClick={()=>download(visible)} variant="ghost"><Icon name="chart"/>Exportar CSV</Button>
        </div>
      </div>
      <div className="platform-ops-filters" role="group" aria-label="Filtrar a fila">
        {([{key:'all',label:'Todas'},{key:'attention',label:'Atenção'},{key:'running',label:'Em andamento'},{key:'completed',label:'Concluídas'}] as const)
          .map(item=><Button key={item.key} type="button" className={filter===item.key?'is-active':''}
            aria-pressed={filter===item.key} onClick={()=>setFilter(item.key)} variant="ghost">{item.label}</Button>)}
      </div>
      {!snapshot&&!error?<div className="platform-ops-empty" role="status"><span className="platform-ops-loading" aria-hidden="true"/>Consultando eventos de provisionamento…</div>
        :!visible.length?<div className="platform-ops-empty" role="status">
          <span className="platform-ops-empty-icon"><Icon name={search||filter!=='all'?'search':'package'}/></span>
          <strong>{snapshot?.jobs.length?'Nenhuma empresa neste filtro':'Nenhuma preparação registrada'}</strong>
          <p>{snapshot?.jobs.length?'Experimente outra busca ou situação.':'As próximas empresas criadas aparecerão aqui quando entrarem na fila.'}</p>
        </div>
        :<div className="platform-ops-list">{visible.map(job=><article className="platform-ops-job" key={job.tenantId+':'+job.companyId}>
          <div className="platform-ops-job-summary"><span className="platform-ops-avatar" aria-hidden="true">{Array.from(job.companyName)[0]?.toLocaleUpperCase('pt-BR')??'•'}</span>
            <div className="platform-ops-job-title"><h3>{job.companyName}</h3>
              <p>Atualizada {time(job.updatedAt)} · {job.attempts} {job.attempts===1?'tentativa':'tentativas'}</p></div>
            <span className={`platform-ops-status is-${job.state}`}><span className="platform-ops-dot"/>{labels[job.state]}</span>
          </div>
          <ol className="platform-ops-progress" aria-label={`Etapas da preparação de ${job.companyName}`}>
            {job.steps.map((step,index)=><li className={`is-${step.state}`} key={step.step} title={stepLabels[step.step]??step.step}>
              <span aria-hidden="true">{step.state==='completed'?'✓':index+1}</span><small>{stepLabels[step.step]??step.step}</small></li>)}
          </ol>
          {(job.blockedReason||job.lastErrorCode)&&<p className={`platform-ops-explanation${job.state==='failed'?' is-critical':''}`}>
            <Icon name={job.state==='failed'?'activity':'shield'}/>
            {notes[job.blockedReason??'']??notes[job.lastErrorCode??'']??'Verifique os detalhes desta empresa antes de continuar.'}
            {job.lastErrorCode&&<small>Código: {job.lastErrorCode}</small>}
          </p>}
          <div className="platform-ops-job-footer">
            {job.state==='retry_wait'&&<small>Próxima tentativa prevista: {time(job.nextAttemptAt)}</small>}
            {job.state==='blocked'&&<small>É necessário completar requisitos antes da ativação.</small>}
            {job.state==='completed'&&<small>Preparação concluída. Confirme separadamente a ativação e o plano.</small>}
            <div className="platform-ops-job-actions">
              {canViewDetails&&<a href={`/app/empresas/${encodeURIComponent(job.tenantId)}/${encodeURIComponent(job.companyId)}`} className="company-secondary-button">Ver empresa <Icon name="arrow"/></a>}
              {canRetry&&job.state==='failed'&&job.tenantStatus==='pending'&&<Button type="button" className="company-primary-button"
                onClick={()=>{setConfirm(job);setRetryFeedback(null);}} disabled={busy} variant="ghost">Reprocessar</Button>}
            </div>
          </div>
        </article>)}</div>}
      {snapshot&&<footer className="platform-ops-board-footer">
        <span>Mostrando {visible.length} de até {snapshot.jobs.length} preparações prioritárias. Total na fila: {number(snapshot.summary.jobs)}.</span>
        <span>Servidor: {time(snapshot.serverTime)} · {updatedAt ? `Recebido às ${new Date(updatedAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}` : 'Ainda sem consulta confirmada'} · {auto?'Atualiza a cada 45 s, quando visível e conectado':'Atualização pausada'}{refreshing?' · Sincronizando…':''}</span>
      </footer>}
    </section>
    {snapshot&&<section className="platform-ops-board platform-ops-timeline" id="eventos" aria-label="Eventos recentes da preparação">
      <div className="platform-ops-board-head"><div><span className="platform-eyebrow">TRILHA DE EVENTOS</span><h2>Atividade recente</h2>
        <p>Até 30 eventos persistidos no banco, apresentados do mais recente ao mais antigo.</p></div></div>
      {snapshot.events.length?<ol className="platform-ops-events">{snapshot.events.map(event=><li key={event.id}>
        <span className={`platform-ops-event-symbol is-${event.event}`}><Icon name={event.event==='failed'?'activity':'package'}/></span>
        <div><strong>{eventLabels[event.event]??event.event}</strong>
          <small>{event.companyName} · {time(event.occurredAt)}</small></div>
        {canViewDetails&&<a href={`/app/empresas/${encodeURIComponent(event.tenantId)}/${encodeURIComponent(event.companyId)}`}>Ver empresa <Icon name="arrow"/></a>}
      </li>)}</ol>:<div className="platform-ops-empty">Nenhum evento disponível.</div>}
    </section>}
    <p className="platform-caption platform-ops-caption">O provisionamento é processado por um worker quando configurado e ativo. Este painel acompanha a fila; não realiza cobrança, assinatura nem ativação comercial automática.</p>
    {confirm&&<div className="platform-ops-confirm-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget&&!busy)setConfirm(null);}}>
      <section ref={confirmDialogRef} className="platform-ops-confirm" role="dialog" aria-modal="true" aria-labelledby="platform-ops-confirm-title" aria-describedby="platform-ops-confirm-description">
        <span className="platform-ops-confirm-icon"><Icon name="activity"/></span>
        <h2 id="platform-ops-confirm-title">Reprocessar {confirm.companyName}?</h2>
        <p id="platform-ops-confirm-description">Esta ação registra uma nova tentativa para a empresa com falha. Ela não ativa o cliente nem modifica o plano. Não continue sem revisar a origem do erro.</p>
        {retryFeedback?.tenantId===confirm.tenantId&&retryFeedback.kind==='completed'&&<p className="platform-ops-feedback">Já existe uma solicitação confirmada. Se a empresa continua com falha, você pode solicitar outra tentativa explicitamente.</p>}
        <div className="platform-ops-confirm-actions">
          <Button className="company-secondary-button" type="button" disabled={busy} onClick={()=>setConfirm(null)} variant="ghost">Cancelar</Button>
          <Button className="company-primary-button" type="button" disabled={busy} onClick={()=>void retry(confirm,retryFeedback?.tenantId===confirm.tenantId&&retryFeedback.kind==='completed')} variant="ghost">
            {busy?'Enviando…':retryFeedback?.kind==='completed'?'Nova tentativa':'Confirmar reprocessamento'}
          </Button>
        </div>
      </section>
    </div>}
  </>;
}
