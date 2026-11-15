import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {useEffect,useRef,useState} from 'react';
import {Printer,Warning} from '@phosphor-icons/react';
import type {FoodCompany} from './food-company-access.mjs';
import type {TicketPaperSize} from './food-ticket-paper.mjs';
import {getFoodPrintJobs} from './food-print-jobs-api.mjs';
import {dispatchThermalJob} from './food-print-dispatch.mjs';
import {printWithLocalAgent} from './food-thermal-agent.mjs';
import './styles/food/auto-print.css';

export function FoodAutoPrintControl({company,branchId,paperSize,onDispatched}:{
 company:FoodCompany;branchId:string;paperSize:TicketPaperSize;onDispatched:()=>void
}){
  const [secret,setSecret]=useState(''),[port,setPort]=useState('17841');
  const [enabled,setEnabled]=useState(false),[busy,setBusy]=useState(false);
  const [message,setMessage]=useState(''),[problem,setProblem]=useState(false);
  const terminal=useRef(crypto.randomUUID()),inFlight=useRef(false);
  useEffect(()=>{
    if(!enabled||!branchId||secret.length<32)return;
    const controller=new AbortController();
    let pending=false,stopped=false;
    async function run(){
      if(pending||inFlight.current||stopped||!navigator.onLine||document.visibilityState!=='visible')return;
      pending=true;
      try{
        const {jobs}=await getFoodPrintJobs(fetch,company,branchId,controller.signal);
        if(stopped||controller.signal.aborted)return;
        const job=jobs.find(x=>x.dispatchStatus==null);
        if(!job)return;
        inFlight.current=true;setBusy(true);setMessage('Enviando comanda '+job.id.slice(0,8)+' para o agente local…');
        await dispatchThermalJob({fetcher:fetch,company,branchId,job,
          attemptId:crypto.randomUUID(),terminalId:terminal.current,
          paperSize,key:secret,port:Number(port),printer:printWithLocalAgent});
        if(!stopped){
          setMessage('Via '+job.id.slice(0,8)+' enviada ao socket. Confira o papel antes de marcar como impressa.');
          onDispatched();
        }
      }catch(reason){
        if(stopped)return;
        const code=reason&&typeof reason==='object'&&'code'in reason?String(reason.code):'UNKNOWN';
        if(code==='ALREADY_DISPATCHED'){
          // Outra estação pegou o job: a próxima consulta verá seu estado atualizado.
          onDispatched();
          return;
        }
        setProblem(true);
        setMessage(code==='UNAUTHENTICATED'||code==='FORBIDDEN'
          ?'Seu perfil não está autorizado para impressão automática; operação interrompida.'
          :'Desativado por segurança: houve falha ou impressão incerta. Confira o papel e a fila antes de decidir reimprimir.');
        setEnabled(false);
        onDispatched();
      }finally{
        pending=false;inFlight.current=false;if(!stopped)setBusy(false);
      }
    }
    void run();
    const timer=window.setInterval(()=>void run(),4000);
    const resume=()=>void run();
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('online',resume);
    return()=>{stopped=true;controller.abort();window.clearInterval(timer);
      document.removeEventListener('visibilitychange',resume);window.removeEventListener('online',resume);};
  },[enabled,company,branchId,paperSize,secret,port,onDispatched]);
  return <section className="fd-auto-print" aria-label="Impressão automática neste terminal">
    <div className="fd-auto-print-title"><Printer size={19}/><strong>Terminal de impressão automática</strong></div>
    <p>Este computador envia comandas novas ao agente ESC/POS enquanto a aba estiver visível e conectada. A chave fica só na memória. Nenhuma via é marcada como impressa sem conferência física.</p>
    <div className="fd-auto-print-fields">
      <Label>Chave local do agente<Input type="password" autoComplete="off" value={secret}
        disabled={enabled||busy} onChange={e=>setSecret(e.target.value)}/></Label>
      <Label>Porta<Input type="number" min={1024} max={65535} value={port}
        disabled={enabled||busy} onChange={e=>setPort(e.target.value)}/></Label>
      <Button type="button" className={enabled?'fd-secondary':'fd-primary'}
        disabled={busy||(!enabled&&(secret.length<32||!Number.isInteger(Number(port))||Number(port)<1024||Number(port)>65535))}
        aria-pressed={enabled} onClick={()=>{setEnabled(v=>!v);setProblem(false);setMessage('');}} variant="ghost">
        {busy?'Enviando…':enabled?'Desativar automação':'Ativar neste caixa'}
      </Button>
    </div>
    {message&&<p role={problem?'alert':'status'} className={problem?'fd-inline-error':'fd-real-feedback'}>
      {problem&&<Warning size={16}/>} {message}</p>}
    {enabled&&<p className="fd-demo-note">Ativo neste terminal. Se perder rede ou foco, a impressão pausa. Não feche o navegador durante a operação.</p>}
  </section>;
}
