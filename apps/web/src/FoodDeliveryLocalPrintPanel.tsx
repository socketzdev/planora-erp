import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "@/components/ui/collapsible";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
// Delivery ainda não usa a fila transacional de comandas de mesa.
// Impressão EXPRESSAMENTE manual; nenhuma alegação de impressão física ou dedupe global.
import {useState} from 'react';
import {Printer} from '@phosphor-icons/react';
import type {FoodPrintJob} from './food-print-jobs-api.mjs';
import {printWithLocalAgent,ThermalAgentError} from './food-thermal-agent.mjs';
import type {TicketPaperSize} from './food-ticket-paper.mjs';
import './styles/food/local-print-agent.css';
export function FoodDeliveryLocalPrintPanel({job,paperSize}:{job:FoodPrintJob;paperSize:TicketPaperSize}){
  const [secret,setSecret]=useState(''),[port,setPort]=useState('17841');
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const [problem,setProblem]=useState(false),[ack,setAck]=useState(false);
  async function send(){
    if(busy||!ack)return;setBusy(true);setNotice('');setProblem(false);
    try{
      await printWithLocalAgent(fetch,job,paperSize,secret,Number(port),crypto.randomUUID());
      setNotice('Enviado ao socket. Confira a impressão física e os dados de entrega.');
    }catch(error){
      const code=error instanceof ThermalAgentError?error.code:'UNKNOWN_PRINT_STATUS';
      setProblem(true);
      setNotice(code==='UNAUTHENTICATED'?'Chave local inválida.':'Impressão incerta. Confira papel antes de repetir; a via pode ter sido impressa.');
    }finally{setBusy(false);}
  }
  return <Collapsible className="fd-local-agent"><CollapsibleTrigger asChild><Button type="button" className="fd-local-agent-trigger" variant="ghost"><Printer size={16}/> Enviar via de entrega (manual)</Button></CollapsibleTrigger>
    <CollapsibleContent className="fd-local-agent-body">
      <p>Entrega não está na fila automática de mesas. Não há deduplicação entre terminais: confirme a via física antes de repetir.</p>
      <Label>Chave local<Input type="password" autoComplete="off" disabled={busy} value={secret}
        onChange={e=>setSecret(e.target.value)}/></Label>
      <Label>Porta<Input type="number" min={1024} max={65535} disabled={busy} value={port}
        onChange={e=>setPort(e.target.value)}/></Label>
      <Label><Checkbox disabled={busy} checked={ack} onCheckedChange={checked=>setAck(checked===true)}/> Verifiquei a impressora para evitar duplicar o pedido</Label>
      <Button className="fd-secondary" type="button" disabled={busy||!ack||secret.length<32}
        onClick={()=>void send()} variant="ghost">{busy?'Enviando…':'Enviar via '+paperSize+' mm'}</Button>
      {notice&&<p role={problem?'alert':'status'} className={problem?'fd-inline-error':'fd-real-feedback'}>{notice}</p>}
    </CollapsibleContent>
  </Collapsible>;
}
