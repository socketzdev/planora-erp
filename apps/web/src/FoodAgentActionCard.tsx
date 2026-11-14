import {ShieldCheck,CheckCircle, X, Sparkle,Clock} from '@phosphor-icons/react';
import {useEffect,useState} from 'react';
import type {AgentPlan} from './food-agent-api.mjs';

export default function FoodAgentActionCard({
 proposal,busy,onConfirm,onReject
}:{proposal:Extract<AgentPlan,{status:'approval_required'}>;busy:boolean;onConfirm:()=>void;onReject:()=>void}){
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{const tick=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(tick);},[]);
 const expires=Date.parse(proposal.expiresAt);
 const remaining=Math.max(0,Math.ceil((expires-now)/1000));
 const expired=remaining===0;
 const countdown=String(Math.floor(remaining/60)).padStart(2,'0')+':'+String(remaining%60).padStart(2,'0');
 const price=(proposal.product.priceCents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const expiry=new Date(proposal.expiresAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
 return <section className="pai-agent-action" aria-label="Proposta aguardando confirmação humana">
   <div className="pai-agent-action-top">
     <span className="pai-agent-action-icon"><Sparkle size={20} weight="fill"/></span>
     <div><span className="pai-agent-action-kicker">PLANORA AGENT · AÇÃO PREPARADA</span><h3>Cadastrar produto</h3></div>
     <span className={'pai-agent-action-pill '+(expired?'is-expired':'')}>{expired?'Expirada':'Aguardando você'}</span>
   </div>
   <div className="pai-agent-steps" aria-label="Etapas da tarefa">
     <span className="is-done"><CheckCircle size={13}/> Entendeu</span>
     <span className="is-done"><CheckCircle size={13}/> Validou</span>
     <span className="is-current"><ShieldCheck size={13}/> Sua aprovação</span>
   </div>
   <dl className="pai-agent-fields">
     <div><dt>Produto</dt><dd>{proposal.product.name}</dd></div>
     <div><dt>Categoria</dt><dd>{proposal.product.category}</dd></div>
     <div><dt>Preço</dt><dd>{price}</dd></div>
     <div><dt>Descrição</dt><dd>{proposal.product.description||'Sem descrição'}</dd></div>
   </dl>
   <p>A ação será aplicada somente nesta unidade. O servidor revalida suas permissões no momento da confirmação.</p>
   <p className={'pai-agent-expiry '+(expired?'is-expired':'')}><Clock size={15}/>
      {expired?'Esta proposta expirou. Solicite uma nova para continuar.':'Tempo para aprovar: '+countdown}
   </p>
   <div className="pai-agent-buttons">
     <button className="pai-agent-approve" type="button" disabled={busy||expired}
       onClick={onConfirm}><ShieldCheck size={17}/> {busy?'Executando…':expired?'Proposta expirada':'Confirmar cadastro'}</button>
     <button className="pai-agent-reject" type="button" disabled={busy} onClick={onReject}><X size={16}/> Descartar</button>
   </div>
   <small>Proposta assinada, válida até {expiry}. Nenhuma alteração é feita sem confirmar.</small>
 </section>;
}
