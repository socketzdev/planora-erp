import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "@/components/ui/collapsible";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {useRef,useState} from 'react';
import {Printer} from '@phosphor-icons/react';
import type {FoodCompany} from './food-company-access.mjs';
import type {FoodPrintJob} from './food-print-jobs-api.mjs';
import {printWithLocalAgent,ThermalAgentError} from './food-thermal-agent.mjs';
import {dispatchThermalJob,FoodDispatchError} from './food-print-dispatch.mjs';
import type {TicketPaperSize} from './food-ticket-paper.mjs';
import './styles/food/local-print-agent.css';

export function FoodLocalPrintPanel({company,branchId,job,paperSize,onDispatched}:{
 company:FoodCompany;branchId:string;job:FoodPrintJob;paperSize:TicketPaperSize;onDispatched:()=>void
}){
  const [secret,setSecret]=useState(''),[port,setPort]=useState('17841');
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[problem,setProblem]=useState(false);
  const [acknowledged,setAcknowledged]=useState(false),[reason,setReason]=useState('');
  const terminal=useRef(crypto.randomUUID());
  const retry=job.dispatchStatus!=null;
  async function send(){
    if(busy||(retry&&(!acknowledged||reason.trim().length<8)))return;
    setBusy(true);setNotice('');setProblem(false);
    try{
      const result=await dispatchThermalJob({fetcher:fetch,company,branchId,job,paperSize,
        key:secret,port:Number(port),attemptId:crypto.randomUUID(),terminalId:terminal.current,
        manualRetry:retry,reason:retry?reason.trim():'',printer:printWithLocalAgent});
      if(result.physicalConfirmed!==false)throw new Error('INVALID_PRINT_STATUS');
      setNotice('Comanda enviada ao socket. Confira o papel antes de confirmar no Planora.');
      onDispatched();
    }catch(error){
      setProblem(true);
      const code=error instanceof ThermalAgentError||error instanceof FoodDispatchError?error.code:'UNKNOWN_PRINT_STATUS';
      setNotice(code==='UNAUTHENTICATED'?'Chave local incorreta. Verifique a configuração do terminal.'
        :code==='AGENT_UNREACHABLE'?'Agente de impressão não encontrado neste computador.'
        :code==='ALREADY_DISPATCHED'?'Outro terminal já assumiu esta comanda. Atualize a fila antes de qualquer reimpressão.'
        :code==='REPORT_FAILED'?'Envio incerto no servidor. Confira o papel físico e o histórico antes de repetir.'
        :'Impressão física incerta. Confira a impressora antes de tentar novamente. Outra via pode duplicar o preparo.');
      onDispatched();
    }finally{setBusy(false);}
  }
  return <Collapsible className="fd-local-agent">
    <CollapsibleTrigger asChild><Button type="button" className="fd-local-agent-trigger" variant="ghost"><Printer size={17}/> Impressão direta ESC/POS com controle de tentativa</Button></CollapsibleTrigger>
    <CollapsibleContent className="fd-local-agent-body">
      <p>Disponível somente no caixa com agente local. Toda tentativa é registrada no servidor. O resultado do socket não equivale à confirmação do papel.</p>
      <Label>Chave local<Input type="password" autoComplete="off" value={secret} disabled={busy}
        onChange={event=>setSecret(event.target.value)} placeholder="Chave configurada no agente"/></Label>
      <Label>Porta local<Input type="number" min="1024" max="65535" value={port} disabled={busy}
        onChange={event=>setPort(event.target.value)}/></Label>
      {retry&&<div className="fd-print-retry-warning">
        <p><strong>Atenção:</strong> já existe uma tentativa ({job.dispatchStatus}). O resultado físico pode ser desconhecido. Reimprimir pode duplicar o preparo.</p>
        <Label><Checkbox checked={acknowledged} onCheckedChange={checked=>setAcknowledged(checked===true)}
          disabled={busy}/> Conferi a impressora e assumo o risco de nova via</Label>
        <Label>Justificativa da reimpressão<Input type="text" maxLength={120} value={reason}
          disabled={busy} onChange={e=>setReason(e.target.value)} placeholder="Ex.: faltou papel no terminal"/></Label>
      </div>}
      <Button type="button" className="fd-secondary"
        disabled={busy||secret.length<32||(retry&&(!acknowledged||reason.trim().length<8))}
        onClick={()=>void send()} variant="ghost"><Printer size={16}/>{busy?'Enviando…':retry?'Reimprimir com auditoria':'Enviar via '+paperSize+' mm'}</Button>
      {notice&&<p role={problem?'alert':'status'} className={problem?'fd-inline-error':'fd-real-feedback'}>{notice}</p>}
    </CollapsibleContent>
  </Collapsible>;
}
