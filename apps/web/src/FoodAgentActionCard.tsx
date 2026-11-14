import {ShieldCheck,CheckCircle,X,Sparkle,Clock} from '@phosphor-icons/react';
import {useEffect,useState} from 'react';
import type {AgentPlan} from './food-agent-api.mjs';

type Pending=Extract<AgentPlan,{status:'approval_required'}>;
export default function FoodAgentActionCard({
 proposal,busy,onConfirm,onReject
}:{proposal:Pending;busy:boolean;onConfirm:()=>void;onReject:()=>void}){
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{setNow(Date.now());const tick=window.setInterval(()=>setNow(Date.now()),1000);
   return()=>window.clearInterval(tick);},[proposal.expiresAt]);
 const expires=Date.parse(proposal.expiresAt),remaining=Math.max(0,Math.ceil((expires-now)/1000)),expired=remaining===0;
 const countdown=String(Math.floor(remaining/60)).padStart(2,'0')+':'+String(remaining%60).padStart(2,'0');
 const expiry=new Date(proposal.expiresAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
 const title=proposal.action==='food.product.create'?'Cadastrar produto':
   proposal.action==='food.stock.create'?'Cadastrar item de estoque':'Cadastrar mesa';
 const details: {label:string;value:string}[]=proposal.action==='food.product.create'?[
   {label:'Produto',value:proposal.product.name},
   {label:'Categoria',value:proposal.product.category},
   {label:'Preço',value:(proposal.product.priceCents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})},
   {label:'Descrição',value:proposal.product.description||'Sem descrição'}
 ]:proposal.action==='food.stock.create'?[
   {label:'Insumo',value:proposal.resource.name},
   {label:'Unidade',value:proposal.resource.unit},
   {label:'Quantidade inicial',value:String(proposal.resource.quantity)},
   {label:'Estoque mínimo',value:String(proposal.resource.minQuantity)}
 ]:[
   {label:'Mesa',value:proposal.resource.name},
   {label:'Área',value:proposal.resource.area},
   {label:'Capacidade',value:proposal.resource.capacity===null?'Não informada':String(proposal.resource.capacity)+' pessoas'}
 ];
 return <section className="pai-agent-action" aria-label="Proposta aguardando confirmação humana">
  <div className="pai-agent-action-top">
   <span className="pai-agent-action-icon"><Sparkle size={20} weight="fill"/></span>
   <div><span className="pai-agent-action-kicker">PLANORA AGENT · AÇÃO PREPARADA</span><h3>{title}</h3></div>
   <span className={'pai-agent-action-pill '+(expired?'is-expired':'')}>{expired?'Expirada':'Aguardando você'}</span>
  </div>
  <div className="pai-agent-steps" aria-label="Etapas da tarefa">
   <span className="is-done"><CheckCircle size={13}/> Entendeu</span>
   <span className="is-done"><CheckCircle size={13}/> Validou</span>
   <span className="is-current"><ShieldCheck size={13}/> Sua aprovação</span>
  </div>
  <dl className="pai-agent-fields">{details.map(field=>
   <div key={field.label}><dt>{field.label}</dt><dd>{field.value}</dd></div>)}</dl>
  <p>A ação será aplicada somente nesta unidade. O servidor revalida suas permissões no momento da confirmação.</p>
  <p className={'pai-agent-expiry '+(expired?'is-expired':'')}><Clock size={15}/>
   {expired?'Esta proposta expirou. Solicite uma nova para continuar.':'Tempo para aprovar: '+countdown}</p>
  <div className="pai-agent-buttons">
   <button className="pai-agent-approve" type="button" disabled={busy||expired} onClick={onConfirm}>
    <ShieldCheck size={17}/>{busy?'Executando…':expired?'Proposta expirada':title}</button>
   <button className="pai-agent-reject" type="button" disabled={busy} onClick={onReject}><X size={16}/> Descartar</button>
  </div>
  <small>Proposta assinada, válida até {expiry}. Nenhuma alteração é feita sem confirmar.</small>
 </section>;
}
