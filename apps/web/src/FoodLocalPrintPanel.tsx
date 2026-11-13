import {useState} from 'react';
import {Printer} from '@phosphor-icons/react';
import type {FoodPrintJob} from './food-print-jobs-api.mjs';
import {printWithLocalAgent,ThermalAgentError} from './food-thermal-agent.mjs';
import type {TicketPaperSize} from './food-ticket-paper.mjs';
import './styles/food/local-print-agent.css';

export function FoodLocalPrintPanel({job,paperSize}:{job:FoodPrintJob;paperSize:TicketPaperSize}){
  const [secret,setSecret]=useState('');
  const [port,setPort]=useState('17841');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [problem,setProblem]=useState(false);
  async function send(){
    if(busy)return;
    setBusy(true);setNotice('');setProblem(false);
    try{
      // Novo ID somente por clique explícito. Sem reenvio automático em falha.
      await printWithLocalAgent(fetch,job,paperSize,secret,Number(port),crypto.randomUUID());
      setNotice('Enviado para a conexão da impressora. Confira o papel físico antes de marcar como conferido.');
    }catch(reason){
      const code=reason instanceof ThermalAgentError?reason.code:'UNKNOWN_PRINT_STATUS';
      setProblem(true);
      setNotice(code==='UNAUTHENTICATED'?'Chave local incorreta. Confira a configuração do agente.'
        :code==='AGENT_UNREACHABLE'?'Agente não encontrado neste computador. Use a impressão do navegador ou configure o agente local.'
        :code==='INVALID_INPUT'?'Informe a chave local de pelo menos 32 caracteres e a porta correta.'
        :'Saída física incerta. Confira a impressora antes de tentar novamente. Nova tentativa pode duplicar a via.');
    }finally{setBusy(false);}
  }
  return <details className="fd-local-agent">
    <summary><Printer size={17}/> Impressão direta ESC/POS em rede (opcional)</summary>
    <div className="fd-local-agent-body">
      <p>Disponível no computador onde o agente local está instalado. Não funciona automaticamente do celular. A chave não é salva no navegador.</p>
      <label>Chave local<input type="password" autoComplete="off" value={secret}
        onChange={event=>setSecret(event.target.value)} placeholder="Chave configurada no terminal"/></label>
      <label>Porta local<input type="number" min="1024" max="65535" value={port}
        onChange={event=>setPort(event.target.value)}/></label>
      <button type="button" className="fd-secondary" disabled={busy||secret.length<32}
        onClick={()=>void send()}><Printer size={16}/>{busy?'Enviando…':'Enviar via '+paperSize+' mm'}</button>
      {notice&&<p role={problem?'alert':'status'} className={problem?'fd-inline-error':'fd-real-feedback'}>{notice}</p>}
    </div>
  </details>;
}
