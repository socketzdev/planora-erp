import {useEffect,useRef} from 'react';
import {Printer,X} from '@phosphor-icons/react';
import type {FoodSession} from './food-session-api.mjs';

export function FoodTicketPreview({companyName,tableName,tableArea,session,onClose}:{
  companyName:string;tableName:string;tableArea:string;session:FoodSession;onClose:()=>void;
}){
  const closeButton=useRef<HTMLButtonElement>(null);
  const latestOnClose=useRef(onClose);latestOnClose.current=onClose;
  const printable=session.items.filter(item=>!['draft','cancelled'].includes(item.state));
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
    <section className="fd-ticket-dialog" role="dialog" aria-modal="true" aria-labelledby="fd-ticket-title">
      <div className="fd-ticket-preview-heading">
        <div><strong id="fd-ticket-title">Comanda para impressão</strong>
          <p>Esta é a comanda completa, inclusive itens já impressos. Selecione a impressora térmica de 80 mm.</p></div>
        <button ref={closeButton} aria-label="Fechar prévia" type="button" onClick={onClose}><X size={20}/></button>
      </div>
      <div className="fd-ticket-slip" id="fd-print-slip">
        <div className="fd-ticket-brand">PLANORA FOOD</div>
        <div className="fd-ticket-caption">COMANDA COMPLETA · CONFERÊNCIA DE PRODUÇÃO</div>
        <div className="fd-ticket-separator"/>
        <p className="fd-ticket-establishment">{companyName}</p>
        <div className="fd-ticket-table"><strong>{tableName}</strong><span>{tableArea}</span></div>
        <dl className="fd-ticket-info">
          <div><dt>Atendimento</dt><dd>{session.id.slice(0,8).toUpperCase()}</dd></div>
          <div><dt>Emitida</dt><dd>{new Date().toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})}</dd></div>
          <div><dt>Responsável</dt><dd>{session.openedBy||'Atendimento da unidade'}</dd></div>
        </dl>
        <div className="fd-ticket-separator"/>
        <h3>Itens registrados</h3>
        <ul className="fd-ticket-items">{printable.map(item=><li key={item.id}>
          <b>{item.quantity}×</b><div><strong>{item.name}</strong>
            {item.notes&&<span>OBS: {item.notes}</span>}</div>
        </li>)}</ul>
        {!printable.length&&<p>Nenhum item confirmado para esta comanda.</p>}
        <div className="fd-ticket-separator"/>
        <p className="fd-ticket-footnote">Reimpressão da comanda completa. Confira duplicidades antes de preparar.</p>
        <div className="fd-ticket-end">· · · · ·</div>
      </div>
      <div className="fd-ticket-actions">
        <p>Prévia de todos os itens confirmados, incluindo os anteriores. Reimprimir pode duplicar a preparação. A confirmação física deve ser feita pela equipe.</p>
        <button type="button" className="fd-secondary" onClick={onClose}>Voltar</button>
        <button type="button" className="fd-primary" disabled={!printable.length} onClick={()=>window.print()}>
          <Printer size={20}/> Imprimir comanda</button>
      </div>
    </section>
  </div>;
}
