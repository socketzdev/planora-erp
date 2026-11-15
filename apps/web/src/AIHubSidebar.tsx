import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {useState,type ReactNode} from 'react';
import {ChatCircleDots,Plus,MagnifyingGlass,ClockCounterClockwise,Wrench,ChartBar,
  ShieldCheck,CheckCircle,WarningCircle,ArrowCounterClockwise,CaretLeft,CaretRight,
  Sparkle,Lock,Clock} from '@phosphor-icons/react';
import {hubRecent,type HubConversation,type HubEvent} from './ai-hub-sessions.mjs';
import type {AgentAuditEvent} from './food-agent-api.mjs';

type Tab='chats'|'tools'|'activity'|'workflows';
type Tool={title:string;description:string;mode:'read'|'approval'|'guided'};
type Props={
 domain:'food'|'platform';open:boolean;onToggle:()=>void;
 chats:HubConversation[];activeId:string;onOpenChat:(id:string)=>void;onNewChat:()=>void;
 onPrompt:(prompt:string)=>void;disabled:boolean;
 prompts:readonly string[];tools:readonly Tool[];
 auditEvents?:readonly AgentAuditEvent[];onAuditRefresh?:()=>void;
 workflowPanel?:ReactNode;
};

function EventIcon({event}:{event:HubEvent}){
 switch(event.kind){
  case 'completed':return <CheckCircle weight="fill" size={17}/>;
  case 'failed':return <WarningCircle weight="fill" size={17}/>;
  case 'rejected':case 'cancelled':return <ArrowCounterClockwise size={17}/>;
  case 'approval':return <ShieldCheck size={17}/>;
  default:return <Sparkle size={17}/>;
 }
}
export default function AIHubSidebar({domain,open,onToggle,chats,activeId,onOpenChat,onNewChat,onPrompt,
 disabled,prompts,tools,auditEvents,onAuditRefresh,workflowPanel}:Props){
 const [tab,setTab]=useState<Tab>('chats');
 const [filter,setFilter]=useState('');
 const active=chats.find(item=>item.id===activeId);
 const items=hubRecent(chats,filter);
 return <nav className={'pai-hub-rail '+(open?'is-expanded':'is-collapsed')} aria-label="Central do Planora Agent">
   <header className="pai-hub-rail-head">
     {open&&<div className="pai-hub-brand"><span className="pai-hub-brand-icon"><Sparkle size={18} weight="fill"/></span>
       <span><strong>Planora Agent</strong><small>{domain==='food'?'Espaço Food':'Superadmin'}</small></span></div>}
     <Button className="pai-hub-collapse" type="button" onClick={onToggle}
       aria-expanded={open} aria-label={open?'Recolher central do agente':'Expandir central do agente'}
       title={open?'Recolher painel':'Mostrar painel'} variant="ghost">{open?<CaretLeft size={17}/>:<CaretRight size={17}/>}</Button>
   </header>
   {open&&<>
     <Button className="pai-hub-new" type="button" onClick={onNewChat} disabled={disabled} variant="ghost">
       <Plus size={17} weight="bold"/> Nova conversa</Button>
     <div className={"pai-hub-tabs "+(workflowPanel?"has-workflows":"")} role="tablist" aria-label="Área da inteligência">
       <Button type="button" role="tab" aria-selected={tab==='chats'} className={tab==='chats'?'is-selected':''} onClick={()=>setTab('chats')} variant="ghost">
         <ChatCircleDots size={17}/> <span>Chats</span></Button>
       <Button type="button" role="tab" aria-selected={tab==='tools'} className={tab==='tools'?'is-selected':''} onClick={()=>setTab('tools')} variant="ghost">
         <Wrench size={17}/> <span>Ferramentas</span></Button>
       <Button type="button" role="tab" aria-selected={tab==='activity'} className={tab==='activity'?'is-selected':''} onClick={()=>setTab('activity')} variant="ghost">
         <ChartBar size={17}/> <span>Atividade</span></Button>
       {workflowPanel&&<Button type="button" role="tab" aria-selected={tab==='workflows'} className={tab==='workflows'?'is-selected':''} onClick={()=>setTab('workflows')} variant="ghost">
         <Clock size={17}/> <span>Fluxos</span></Button>}
     </div>
     {tab==='workflows'&&workflowPanel&&<div role="tabpanel" aria-label="Workflows automáticos">{workflowPanel}</div>}
     {tab==='chats'&&<section className="pai-hub-rail-section" role="tabpanel" aria-label="Conversas recentes">
       <Label className="pai-hub-search"><MagnifyingGlass size={17} aria-hidden="true"/>
         <span className="pai-sr">Buscar conversas desta sessão</span>
         <Input type="search" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Buscar conversa…" maxLength={64}/></Label>
       <p className="pai-hub-rail-title"><ClockCounterClockwise size={15}/> Recentes nesta página</p>
       <div className="pai-hub-chats">
         {items.length===0&&<p className="pai-hub-muted">Nenhuma conversa encontrada.</p>}
         {items.map(chat=><Button className={'pai-hub-chat-item '+(chat.id===activeId?'is-active':'')} type="button"
            key={chat.id} disabled={disabled} aria-current={chat.id===activeId?'page':undefined}
            onClick={()=>onOpenChat(chat.id)} title={chat.title} variant="ghost">
            <ChatCircleDots size={16}/><span>{chat.title}</span>
            {chat.id===activeId&&<span className="pai-hub-current-dot" aria-hidden="true"/>}
          </Button>)}
       </div>
       <p className="pai-hub-rail-title"><Sparkle size={15}/> Para começar</p>
       <div className="pai-hub-quick">{prompts.map(prompt=><Button key={prompt} type="button" disabled={disabled} onClick={()=>onPrompt(prompt)} variant="ghost">
         {prompt}</Button>)}</div>
     </section>}
     {tab==='tools'&&<section className="pai-hub-rail-section" role="tabpanel" aria-label="Ferramentas disponíveis">
       <p className="pai-hub-rail-title"><Wrench size={15}/> Capacidades reais</p>
       {tools.map(tool=><div key={tool.title} className="pai-hub-tool">
         <div className="pai-hub-tool-head"><strong>{tool.title}</strong>
           <span className={'pai-hub-tool-mode is-'+tool.mode}>{tool.mode==='read'?'Leitura':tool.mode==='approval'?'Aprovação':'Guiada'}</span></div>
         <p>{tool.description}</p>
       </div>)}
       <p className="pai-hub-disclaimer"><Lock size={15}/> O agente só usa ferramentas permitidas pelo servidor.</p>
     </section>}
     {tab==='activity'&&<section className="pai-hub-rail-section" role="tabpanel" aria-label="Atividade da conversa atual">
       <p className="pai-hub-rail-title"><ChartBar size={15}/> Etapas recentes</p>
       {!active?.events.length&&<p className="pai-hub-muted">Quando você usar o agente, as etapas desta conversa aparecerão aqui.</p>}
       <ol className="pai-hub-events">
         {[...(active?.events??[])].reverse().map((event,index)=><li key={event.at+'-'+index} className={'is-'+event.kind}>
           <span className="pai-hub-event-icon"><EventIcon event={event}/></span>
           <div><strong>{event.label}</strong><time dateTime={new Date(event.at).toISOString()}>
             {new Date(event.at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</time></div>
         </li>)}
       </ol>
       {auditEvents&&<div className="pai-hub-server-audit" aria-label="Auditoria persistente do servidor">
         <div className="pai-hub-server-audit-head">
           <strong><ShieldCheck size={15}/> Histórico confirmado pelo servidor</strong>
           <Button type="button" onClick={onAuditRefresh} aria-label="Atualizar auditoria" disabled={!onAuditRefresh} variant="ghost">Atualizar</Button>
         </div>
         <p>Operações de cadastro desta unidade. Sem conteúdo de conversas.</p>
         {auditEvents.length===0?<p className="pai-hub-muted">Nenhum evento disponível para este acesso.</p>:<ol className="pai-hub-events">
           {auditEvents.map((event,index)=><li key={event.key+event.event+index} className={event.event==='completed'?'is-completed':'is-approval'}>
             <span className="pai-hub-event-icon">{event.event==='completed'?<CheckCircle size={15}/>:<ShieldCheck size={15}/>}</span>
             <div><strong>{event.action==='food.table.create'?'Mesa':event.action==='food.stock.create'?'Estoque':'Produto'}: {event.event==='completed'?'cadastrado':'proposta registrada'} {event.own?'· você':''}</strong>
               <time dateTime={event.occurredAt}>{new Date(event.occurredAt).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</time></div>
           </li>)}
         </ol>}
       </div>}
     </section>}
     <footer className="pai-hub-rail-footer"><ShieldCheck size={15}/> Conversas temporárias nesta página, sem salvamento permanente.</footer>
   </>}
 </nav>;
}
