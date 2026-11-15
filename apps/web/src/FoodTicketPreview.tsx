import { Button } from "@/components/ui/button";
import {useEffect,useRef,useState} from 'react';
import {Printer,X} from '@phosphor-icons/react';
import type {FoodSession} from './food-session-api.mjs';
import {selectTicketItems} from './food-ticket-batch.mjs';
import {readPaperPreference,savePaperPreference,type TicketPaperSize} from './food-ticket-paper.mjs';

export function FoodTicketPreview({companyName,tableName,tableArea,session,itemIds,onClose}:{
  companyName:string;tableName:string;tableArea:string;session:FoodSession;itemIds:string[]|null;onClose:()=>void;
}){
  const closeButton=useRef<HTMLButtonElement>(null);
  const latestOnClose=useRef(onClose);latestOnClose.current=onClose;
  const printable=selectTicketItems(session.items,itemIds);
  const [paperSize,setPaperSize]=useState<TicketPaperSize>(()=>{
    try{return readPaperPreference(window.localStorage);}catch{return '80';}
  });
  function changePaper(next:TicketPaperSize){
    setPaperSize(next);
    try{savePaperPreference(window.localStorage,next);}catch{/* Navegação privada sem armazenamento. */}
  }
  useEffect(()=>{
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    closeButton.current?.focus();
    const keydown=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();latestOnClose.current();}
      if(event.key==='Tab'){
        // Incluir também o botão de fechar no ciclo; não prender o teclado
        // somente dentro do rodapé da comanda.
        const root=closeButton.current?.closest('.fd-ticket-dialog');
        const buttons=Array.from(root?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')??[])
          .filter(button=>button.getClientRects().length>0);
        if(!buttons.length)return;
        if(event.shiftKey&&document.activeElement===buttons[0]){event.preventDefault();buttons[buttons.length-1].focus();}
        else if(!event.shiftKey&&document.activeElement===buttons[buttons.length-1]){event.preventDefault();buttons[0].focus();}
      }
    };
    document.addEventListener('keydown',keydown);
    return ()=>{document.removeEventListener('keydown',keydown);previous?.focus();};
  },[]);
  return <div className="fd-ticket-overlay" role="presentation">
    <section className="fd-ticket-dialog" role="dialog" aria-modal="true" aria-labelledby="fd-ticket-title" data-paper-size={paperSize}>
      <div className="fd-ticket-preview-heading">
        <div><strong id="fd-ticket-title">Comanda para impressão</strong>
          <p>{itemIds?'Somente os novos itens confirmados neste lote.':'Reimpressão completa, inclusive itens já enviados.'} Selecione a bobina de 58 ou 80 mm e configure o mesmo tamanho no driver da impressora.</p></div>
        <Button ref={closeButton} aria-label="Fechar prévia" type="button" onClick={onClose} variant="ghost"><X size={20}/></Button>
      </div>
      <fieldset className="fd-ticket-paper" aria-label="Largura da bobina"><legend>Bobina da impressora</legend>
        <div role="group" aria-label="Escolher largura de papel">
          {(['58','80'] as const).map(size=><Button key={size} type="button" aria-pressed={paperSize===size}
            className={paperSize===size?'is-active':''} onClick={()=>changePaper(size)} variant="ghost">{size} mm</Button>)}
        </div>
      </fieldset>
      <div className="fd-ticket-slip" id="fd-print-slip" data-paper-size={paperSize}>
        <div className="fd-ticket-brand">PLANORA FOOD</div>
        <div className="fd-ticket-caption">{itemIds?'NOVA VIA DE PRODUÇÃO':'REIMPRESSÃO COMPLETA'} · CONFERÊNCIA</div>
        <div className="fd-ticket-separator"/>
        <p className="fd-ticket-establishment">{companyName}</p>
        <div className="fd-ticket-table"><strong>{tableName}</strong><span>{tableArea}</span></div>
        <dl className="fd-ticket-info">
          <div><dt>Atendimento</dt><dd>{session.id.slice(0,8).toUpperCase()}</dd></div>
          <div><dt>Emitida</dt><dd>{new Date().toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})}</dd></div>
          <div><dt>Responsável</dt><dd>{session.openedBy||'Atendimento da unidade'}</dd></div>
        </dl>
        <div className="fd-ticket-separator"/>
        <h3>{itemIds?'Novos itens confirmados':'Todos os itens registrados'}</h3>
        <ul className="fd-ticket-items">{printable.map(item=><li key={item.id}>
          <b>{item.quantity}×</b><div><strong>{item.name}</strong>
            {item.notes&&<span>OBS: {item.notes}</span>}</div>
        </li>)}</ul>
        {!printable.length&&<p>Nenhum item confirmado para esta comanda.</p>}
        <div className="fd-ticket-separator"/>
        <p className="fd-ticket-footnote">{itemIds?'Via dos novos itens deste lote. Confira a impressão antes de preparar.':'Reimpressão completa. Confira duplicidades antes de preparar.'}</p>
        <div className="fd-ticket-end">· · · · ·</div>
      </div>
      <div className="fd-ticket-actions">
        <p>{itemIds?'Esta via inclui somente os itens identificados neste envio.':'A reimpressão inclui os itens antigos e pode causar preparação duplicada.'} Ajuste o tamanho da página no diálogo de impressão; abrir o diálogo não confirma a saída do papel.</p>
        <Button type="button" className="fd-secondary" onClick={onClose} variant="ghost">Voltar</Button>
        <Button type="button" className="fd-primary" disabled={!printable.length} onClick={()=>window.print()} variant="ghost">
          <Printer size={20}/> Imprimir comanda</Button>
      </div>
    </section>
  </div>;
}
