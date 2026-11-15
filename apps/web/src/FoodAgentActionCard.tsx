import { Button } from "@/components/ui/button";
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
 const label=proposal.action==='food.product.create'?'Cadastrar produto'
   :proposal.action==='food.table.create'?'Criar mesa':'Cadastrar insumo de estoque';
 const fields:readonly {title:string;value:string}[]=proposal.action==='food.product.create'?[
   {title:'Produto',value:proposal.product.name},
   {title:'Categoria',value:proposal.product.category},
   {title:'Preço',value:(proposal.product.priceCents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})},
   {title:'Descrição',value:proposal.product.description||'Sem descrição'}
 ]:proposal.action==='food.table.create'?[
   {title:'Mesa',value:proposal.data.name},
   {title:'Área',value:proposal.data.area},
   {title:'Capacidade',value:proposal.data.capacity===null?'Não informada':String(proposal.data.capacity)+' pessoas'}
 ]:[
   {title:'Insumo',value:proposal.data.name},
   {title:'Unidade',value:proposal.data.unit},
   {title:'Quantidade inicial',value:String(proposal.data.quantity)},
   {title:'Estoque mínimo',value:String(proposal.data.minQuantity)}
 ];
 const expiry=new Date(proposal.expiresAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
 return <section className="pai-agent-action" aria-label="Proposta aguardando confirmação humana">
   <div className="pai-agent-action-top">
     <span className="pai-agent-action-icon"><Sparkle size={20} weight="fill"/></span>
     <div><span className="pai-agent-action-kicker">PLANORA AGENT · AÇÃO PREPARADA</span><h3>{label}</h3></div>
     <span className={'pai-agent-action-pill '+(expired?'is-expired':'')}>{expired?'Expirada':'Aguardando você'}</span>
   </div>
   <div className="pai-agent-steps" aria-label="Etapas da tarefa">
     <span className="is-done"><CheckCircle size={13}/> Entendeu</span>
     <span className="is-done"><CheckCircle size={13}/> Validou</span>
     <span className="is-current"><ShieldCheck size={13}/> Sua aprovação</span>
   </div>
   <dl className="pai-agent-fields">
     {fields.map(field=><div key={field.title}><dt>{field.title}</dt><dd>{field.value}</dd></div>)}
   </dl>
   <p>A ação será aplicada somente nesta unidade. O servidor revalida suas permissões no momento da confirmação.</p>
   <p className={'pai-agent-expiry '+(expired?'is-expired':'')}><Clock size={15}/>
      {expired?'Esta proposta expirou. Solicite uma nova para continuar.':'Tempo para aprovar: '+countdown}
   </p>
   <div className="pai-agent-buttons">
     <Button className="pai-agent-approve" type="button" disabled={busy||expired}
       onClick={onConfirm} variant="ghost"><ShieldCheck size={17}/> {busy?'Executando…':expired?'Proposta expirada':'Confirmar cadastro'}</Button>
     <Button className="pai-agent-reject" type="button" disabled={busy} onClick={onReject} variant="ghost"><X size={16}/> Descartar</Button>
   </div>
   <small>Proposta assinada, válida até {expiry}. Nenhuma alteração é feita sem confirmar.</small>
 </section>;
}
