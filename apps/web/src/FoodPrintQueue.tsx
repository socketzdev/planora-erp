import { Button } from "@/components/ui/button";
import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle, Printer, Warning, X } from '@phosphor-icons/react';
import {FoodLocalPrintPanel} from './FoodLocalPrintPanel';
import {FoodAutoPrintControl} from './FoodAutoPrintControl';
import type { FoodCompany } from './food-company-access.mjs';
import { FoodPrintError, confirmFoodPrintJob, getFoodPrintJobs, type FoodPrintJob } from './food-print-jobs-api.mjs';
import { readPaperPreference, savePaperPreference, type TicketPaperSize } from './food-ticket-paper.mjs';

type Snapshot = {scope:string;jobs:FoodPrintJob[];pendingCount:number};
export function FoodPrintQueue({company,branchId,focusedJobId,onFocusConsumed}:{
  company:FoodCompany;branchId:string;focusedJobId:string|null;onFocusConsumed:()=>void;
}){
  const scope=`${company.tenantId}:${company.id}:${branchId}`;
  const [snapshot,setSnapshot]=useState<Snapshot>({scope:'',jobs:[],pendingCount:0});
  const [selected,setSelected]=useState<{scope:string;job:FoodPrintJob}|null>(null);
  const [paperSize,setPaperSize]=useState<TicketPaperSize>(()=>{
    try{return readPaperPreference(window.localStorage);}catch{return '80';}
  });
  const [revision,setRevision]=useState(0);
  const onDispatched=useCallback(()=>setRevision(value=>value+1),[]);
  const [expanded,setExpanded]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const dialogClose=useRef<HTMLButtonElement>(null);
  const selectedJob=selected?.scope===scope?selected.job:null;
  const jobs=snapshot.scope===scope?snapshot.jobs:[];
  const pendingCount=snapshot.scope===scope?snapshot.pendingCount:0;

  useEffect(()=>{
    if(!branchId)return;
    const controller=new AbortController();
    let inFlight=false;
    const refresh=async()=>{
      if(inFlight||controller.signal.aborted)return;
      inFlight=true;
      try{
        const result=await getFoodPrintJobs(fetch,company,branchId,controller.signal);
        if(!controller.signal.aborted){setSnapshot({scope,jobs:result.jobs,pendingCount:result.pendingCount});setError('');}
      }catch(reason){
        if(!controller.signal.aborted&&reason instanceof FoodPrintError&&[401,403,404,428].includes(reason.status)){
          setSnapshot({scope:'',jobs:[],pendingCount:0});setSelected(null);
        }
        if(!controller.signal.aborted)setError(reason instanceof FoodPrintError&&reason.status===401
          ?'Sua sessão expirou. Entre novamente para consultar as impressões.'
          :'Não foi possível consultar as impressões. A fila permanece guardada no banco.');
      }finally{inFlight=false;}
    };
    void refresh();
    const interval=window.setInterval(()=>{
      if(document.visibilityState==='visible'&&navigator.onLine)void refresh();
    },6000);
    const onFocus=()=>{if(document.visibilityState==='visible'&&navigator.onLine)void refresh();};
    window.addEventListener('focus',onFocus);
    return()=>{controller.abort();window.clearInterval(interval);window.removeEventListener('focus',onFocus);};
  },[company.tenantId,company.id,branchId,scope,revision]);

  useEffect(()=>{
    if(!focusedJobId)return;
    const job=jobs.find(item=>item.id===focusedJobId);
    if(job){setSelected({scope,job});setNotice('');onFocusConsumed();}
  },[focusedJobId,jobs,scope,onFocusConsumed]);

  useEffect(()=>{
    if(!selectedJob)return;
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const previousOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    dialogClose.current?.focus();
    const onKey=(event:KeyboardEvent)=>{
      if(event.key==='Escape'&&!busy){event.preventDefault();setSelected(null);}
      if(event.key!=='Tab')return;
      const dialog=document.querySelector<HTMLElement>('#fd-print-queue-dialog');
      const buttons=Array.from(dialog?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')??[]);
      if(!buttons.length)return;
      if(event.shiftKey&&document.activeElement===buttons[0]){event.preventDefault();buttons.at(-1)?.focus();}
      else if(!event.shiftKey&&document.activeElement===buttons.at(-1)){event.preventDefault();buttons[0]?.focus();}
    };
    window.addEventListener('keydown',onKey);
    return()=>{document.body.style.overflow=previousOverflow;window.removeEventListener('keydown',onKey);previous?.focus();};
  },[selectedJob?.id,busy]);

  function changePaper(next:TicketPaperSize){
    setPaperSize(next);
    try{savePaperPreference(window.localStorage,next);}catch{/* Armazenamento opcional. */}
  }
  async function confirm(){
    if(!selectedJob||busy)return;
    setBusy(true);setError('');
    try{
      const result=await confirmFoodPrintJob(fetch,company,branchId,selectedJob.id);
      setNotice(result.replayed?'Comanda já conferida anteriormente.':'Saída da comanda conferida e registrada no histórico.');
      setSelected(null);
      setRevision(value=>value+1);
    }catch{
      setError('Não foi possível registrar a conferência. A comanda continua pendente e pode ser reimpressa.');
    }finally{setBusy(false);}
  }
  if(!branchId)return null;
  return <>
    {<section className="fd-panel fd-print-queue" aria-label="Fila de impressão de comandas">
      <div className="fd-print-queue-heading">
        <span className="fd-print-queue-symbol"><Printer size={21}/></span>
        <div><h2>Comandas pendentes <strong>{pendingCount}</strong></h2>
          <p>Abrir o diálogo não confirma impressão. Confira o papel antes de concluir.</p></div>
      </div>
      <FoodAutoPrintControl key={scope} company={company} branchId={branchId} paperSize={paperSize} onDispatched={onDispatched}/>
      {error&&<p className="fd-inline-error" role="alert">{error} <Button type="button" className="link-button" onClick={()=>setRevision(value=>value+1)} variant="ghost">Atualizar</Button></p>}
      {notice&&<p className="fd-real-feedback" role="status">{notice}</p>}
      <ul className="fd-print-queue-list">{jobs.slice(0,expanded?100:4).map(job=><li key={job.id}>
        <div><strong>{job.payload.tableName}</strong><small>{job.payload.items.length} itens · {new Date(job.createdAt).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})}</small>{job.dispatchStatus&&<small>Despacho: {job.dispatchStatus==='claimed'?'em andamento':job.dispatchStatus==='unknown'?'saída incerta':'enviado ao socket, falta conferir papel'}</small>}</div>
        <Button type="button" className="fd-secondary" onClick={()=>{setSelected({scope,job});setNotice('');}} variant="ghost">Imprimir</Button>
      </li>)}</ul>
      {jobs.length>4&&<Button type="button" className="fd-print-queue-more" onClick={()=>setExpanded(value=>!value)} variant="ghost">{expanded?'Mostrar menos':`Ver ${Math.min(100,jobs.length)} comandas`}</Button>}
      {pendingCount>jobs.length&&<p className="fd-demo-note">Exibindo as 100 pendências mais antigas. Confirme as anteriores para liberar as próximas.</p>}
    </section>}

    {selectedJob&&<div className="fd-ticket-overlay" role="presentation">
      <section className="fd-ticket-dialog" id="fd-print-queue-dialog" role="dialog" aria-modal="true" aria-labelledby="fd-print-job-title">
        <div className="fd-ticket-preview-heading">
          <div><strong id="fd-print-job-title">Via de produção pendente</strong><p>Esta via foi salva no servidor no instante do envio. Reabrir não duplica os pedidos.</p></div>
          <Button ref={dialogClose} type="button" aria-label="Fechar prévia" disabled={busy} onClick={()=>setSelected(null)} variant="ghost"><X size={20}/></Button>
        </div>
        <fieldset className="fd-ticket-paper" aria-label="Largura da bobina">
          <legend>Bobina da impressora</legend>
          <div role="group" aria-label="Escolher largura de papel">{(['58','80'] as const).map(size=><Button key={size} type="button" aria-pressed={paperSize===size} className={paperSize===size?'is-active':''} onClick={()=>changePaper(size)} variant="ghost">{size} mm</Button>)}</div>
        </fieldset>
        <div className="fd-ticket-slip" id="fd-print-slip" data-paper-size={paperSize}>
          <div className="fd-ticket-brand">PLANORA FOOD</div>
          <div className="fd-ticket-caption">VIA DE PRODUÇÃO · {selectedJob.id.slice(0,8).toUpperCase()}</div>
          <div className="fd-ticket-separator"/>
          <p className="fd-ticket-establishment">{company.name}</p>
          <div className="fd-ticket-table"><strong>{selectedJob.payload.tableName}</strong><span>{selectedJob.payload.tableArea}</span></div>
          <dl className="fd-ticket-info">
            <div><dt>Atendimento</dt><dd>{selectedJob.sessionId.slice(0,8).toUpperCase()}</dd></div>
            <div><dt>Enviado em</dt><dd>{new Date(selectedJob.createdAt).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})}</dd></div>
          </dl>
          <div className="fd-ticket-separator"/>
          <h3>Itens deste envio</h3>
          <ul className="fd-ticket-items">{selectedJob.payload.items.map(item=><li key={item.id}>
            <b>{item.quantity}×</b><div><strong>{item.name}</strong>{item.notes&&<span>OBS: {item.notes}</span>}</div>
          </li>)}</ul>
          <div className="fd-ticket-separator"/>
          <p className="fd-ticket-footnote">Reimpressão desta via não representa pedido novo. Confira o papel.</p>
          <div className="fd-ticket-end">· · · · ·</div>
        </div>
        {error&&<p className="fd-inline-error" role="alert">{error}</p>}
        <FoodLocalPrintPanel key={selectedJob.id} company={company} branchId={branchId} job={selectedJob} paperSize={paperSize} onDispatched={onDispatched}/>
        <div className="fd-ticket-actions">
          <p className="fd-print-confirm-note"><Warning size={15} aria-hidden="true"/> O navegador não sabe se a impressora imprimiu. <strong>Só confirme depois de conferir o papel físico e os itens.</strong></p>
          <Button type="button" className="fd-secondary" disabled={busy} onClick={()=>setSelected(null)} variant="ghost">Voltar</Button>
          <Button type="button" className="fd-secondary" disabled={busy} onClick={()=>window.print()} variant="ghost"><Printer size={18}/> Imprimir / Reimprimir</Button>
          <Button type="button" className="fd-primary" disabled={busy} onClick={()=>void confirm()} variant="ghost"><CheckCircle size={18}/>{busy?'Salvando…':'Conferi o papel'}</Button>
        </div>
      </section>
    </div>}
  </>;
}
