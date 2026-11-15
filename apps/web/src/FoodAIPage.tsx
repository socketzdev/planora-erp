import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {tokenUsageLabel} from './ai-token-usage.mjs';
import { useEffect,useRef,useState } from 'react';
import AIHubSidebar from './AIHubSidebar';
import FoodAgentWorkflows from './FoodAgentWorkflows';
import {newHubConversation,addHubConversation,addHubMessage,addHubEvent,clearHubConversation,type HubConversation,type HubEventKind} from './ai-hub-sessions.mjs';
import { Sparkle,PaperPlaneTilt,ShieldCheck,Lock,Trash,Robot,ArrowClockwise,Lightning } from '@phosphor-icons/react';
import type {FoodCompany} from './food-company-access.mjs';
import {getFoodBranches,type FoodBranch} from './food-tables-api.mjs';
import {askPlanoraAI,PlanoraAIError,type AIMessage,type AIReply} from './planora-ai-api.mjs';
import {planFoodAgent,executeFoodAgent,fetchFoodAgentAudit,isFoodAgentIntent,FoodAgentError,type AgentPlan,type AgentAuditEvent} from './food-agent-api.mjs';
import FoodAgentActionCard from './FoodAgentActionCard';
import './styles/food/planora-ai.css';

const starterQuestions=[
  'Quais mesas precisam de atenção agora?',
  'Resuma o cardápio desta unidade.',
  'Quais são as prioridades da operação?',
  'Cadastre uma pizza Margherita por R$ 49,90 na categoria Pizzas',
  'Crie a mesa 12 na área Salão, com 4 lugares',
  'Cadastre insumo farinha no estoque: 5 kg iniciais e mínimo de 2 kg'
];
const foodTools=[
  {title:'Mesas e atendimento',description:'Consulta estados das mesas nesta unidade.',mode:'read'},
  {title:'Cardápio e preços',description:'Consulta uma amostra do cardápio autorizado.',mode:'read'},
  {title:'Estoque mínimo',description:'Leitura disponível somente para gestores.',mode:'read'},
  {title:'Caixa manual',description:'Consulta agregados financeiros para gestores.',mode:'read'},
  {title:'Cadastrar produto',description:'Cria após sua aprovação, com permissões e idempotência.',mode:'approval'},
  {title:'Criar mesa',description:'Cria mesas somente após revisão do gestor.',mode:'approval'},
  {title:'Cadastrar insumo',description:'Cria itens de estoque com quantidade e mínimo explícitos.',mode:'approval'}
] as const;
const formatDate=(value:string)=>{
  const date=new Date(value);
  return Number.isNaN(date.getTime())?'Agora':date.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
};
function messageFor(error:unknown):string{
  if(!(error instanceof PlanoraAIError))return 'O assistente não respondeu. Confira a conexão e tente novamente.';
  const codes:Record<string,string>={
    AI_NOT_CONFIGURED:'A chave do Gemini ainda não está configurada no servidor. Um administrador deve definir GEMINI_API_KEY.',
    AI_PROVIDER_RATE_LIMIT:'O Gemini atingiu um limite temporário. Aguarde e tente novamente.',
    AI_QUOTA_EXCEEDED:'Você atingiu a cota segura de uso. Ela será renovada automaticamente.',
    AI_BUSY:'Já existe uma resposta em andamento ou o servidor está ocupado.',
    AI_CONTENT_BLOCKED:'O provedor bloqueou esta resposta por segurança. Reformule a pergunta.',
    AI_CONSENT_REQUIRED:'Aceite o envio do contexto permitido para usar a IA.',
    FORBIDDEN:'Você não possui acesso a estes dados. Solicite a permissão apropriada.',
    UNAUTHENTICATED:'Sua sessão expirou. Entre novamente no Planora.',
    AI_INVALID_RESPONSE:'A resposta do provedor foi inválida. Nenhuma operação foi executada.',
    AI_INCOMPLETE_RESPONSE:'O Gemini interrompeu a geração. Refaça a pergunta para obter uma resposta completa.',
    AI_SENSITIVE_INPUT:'Evite colar e-mails, documentos ou credenciais no chat. Remova esses dados e tente novamente.',
    AI_CAPABILITY_FORBIDDEN:'Essa consulta exige permissão de gestor. Sua conversa não recebeu dados desse módulo.'
  };
  return codes[error.code]??'Não foi possível conectar ao Gemini. Nenhuma operação foi realizada. Tente novamente.';
}
export function FoodAIPage({company}:{company:FoodCompany}){
  const [branches,setBranches]=useState<FoodBranch[]>([]);
  const [branchId,setBranchId]=useState('');
  const [loadingBranches,setLoadingBranches]=useState(true);
  const [branchError,setBranchError]=useState('');
  const [hub,setHub]=useState<{activeId:string;chats:HubConversation[]}>(()=>{
    const id=crypto.randomUUID();return {activeId:id,chats:[newHubConversation(id)]};
  });
  const [railOpen,setRailOpen]=useState(()=>window.matchMedia('(min-width:761px)').matches);
  const activeId=hub.activeId;
  const messages:AIMessage[]=hub.chats.find(chat=>chat.id===activeId)?.messages??[];
  const appendMessage=(id:string,message:AIMessage)=>setHub(prev=>({...prev,chats:addHubMessage(prev.chats,id,message)}));
  const record=(id:string,kind:HubEventKind,label:string)=>setHub(prev=>({...prev,chats:addHubEvent(prev.chats,id,{kind,label})}));
  const [prompt,setPrompt]=useState('');
  const [consent,setConsent]=useState(false);
  const [replyInfo,setReplyInfo]=useState<AIReply|null>(null);
  const [auditEvents,setAuditEvents]=useState<AgentAuditEvent[]>([]);
  const [proposal,setProposal]=useState<Extract<AgentPlan,{status:'approval_required'}>|null>(null);
  const [agentStage,setAgentStage]=useState<'idle'|'planning'|'reading'|'executing'>('idle');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [revision,setRevision]=useState(0);
  const requestRef=useRef<AbortController|null>(null);
  const messagesEnd=useRef<HTMLDivElement>(null);
  const composerRef=useRef<HTMLTextAreaElement>(null);
  const scope=`${company.tenantId}:${company.id}`;
  useEffect(()=>{
    requestRef.current?.abort();
    const id=crypto.randomUUID();
    setHub({activeId:id,chats:[newHubConversation(id)]});
    setReplyInfo(null);setProposal(null);setAgentStage('idle');setPrompt('');setError('');setConsent(false);setBranchId('');setBranches([]);
  },[scope]);
  useEffect(()=>{
    const controller=new AbortController();
    setLoadingBranches(true);setBranchError('');
    void getFoodBranches(fetch,company,controller.signal)
      .then(result=>{if(!controller.signal.aborted){setBranches(result);setBranchId(current=>result.some(b=>b.id===current)?current:result[0]?.id??'');}})
      .catch(()=>{if(!controller.signal.aborted){setBranches([]);setBranchError('Não foi possível consultar as unidades autorizadas.');}})
      .finally(()=>{if(!controller.signal.aborted)setLoadingBranches(false);});
    return()=>{controller.abort();requestRef.current?.abort();};
  },[company.tenantId,company.id,revision]);
  useEffect(()=>{
    const controller=new AbortController();
    if(!branchId){setAuditEvents([]);return()=>controller.abort();}
    void fetchFoodAgentAudit(fetch,company,branchId,controller.signal)
      .then(items=>{if(!controller.signal.aborted)setAuditEvents(items);})
      .catch(()=>{if(!controller.signal.aborted)setAuditEvents([]);});
    return()=>controller.abort();
  },[branchId,company.tenantId,company.id]);
  async function reloadAudit(){
    if(!branchId)return;
    try{setAuditEvents(await fetchFoodAgentAudit(fetch,company,branchId));}catch{/* Audit unavailable never asserts success. */}
  }
  useEffect(()=>{const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    messagesEnd.current?.scrollIntoView({behavior:reduced?'auto':'smooth',block:'end'});},[messages.length,busy,proposal]);
  useEffect(()=>{
    const onShortcut=(event:KeyboardEvent)=>{
      if(event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase()==='k'){
        event.preventDefault();composerRef.current?.focus();
      }
    };
    document.addEventListener('keydown',onShortcut);
    return()=>document.removeEventListener('keydown',onShortcut);
  },[]);
  function resetChatView(){
    requestRef.current?.abort();requestRef.current=null;
    setPrompt('');setReplyInfo(null);setProposal(null);setAgentStage('idle');setBusy(false);setError('');
  }
  function clear(){
    if(busy&&agentStage==='executing')return;
    resetChatView();
    setHub(prev=>({...prev,chats:clearHubConversation(prev.chats,prev.activeId)}));
  }
  function newConversation(){
    if(busy&&agentStage==='executing')return;
    resetChatView();
    const id=crypto.randomUUID();
    setHub(prev=>({activeId:id,chats:addHubConversation(prev.chats,newHubConversation(id))}));
    composerRef.current?.focus();
  }
  function openConversation(id:string){
    if(busy&&agentStage==='executing'||id===hub.activeId||!hub.chats.some(chat=>chat.id===id))return;
    resetChatView();
    setHub(prev=>({...prev,activeId:id}));
    composerRef.current?.focus();
  }
  function pickPrompt(value:string){setPrompt(value);composerRef.current?.focus();}
  function stop(){
    if(agentStage==='executing')return;
    const wasRunning=Boolean(requestRef.current);
    requestRef.current?.abort();requestRef.current=null;
    if(wasRunning)record(activeId,'cancelled','Consulta interrompida pelo usuário');
    setBusy(false);setAgentStage('idle');
  }
  function changeBranch(next:string){
    if(busy&&agentStage==='executing')return;
    resetChatView();
    const id=crypto.randomUUID();
    setHub({activeId:id,chats:[newHubConversation(id)]});
    setAuditEvents([]);
    setBranchId(next);
  }
  async function send(text:string){
    const question=text.trim();
    if(!branchId||busy||!consent||!question||question.length>2400)return;
    const controller=new AbortController();
    requestRef.current=controller;
    const chatId=activeId;
    const history=messages.slice(-6).map(item=>({role:item.role,text:item.text.slice(-1200)}));
    appendMessage(chatId,{role:'user',text:question});
    record(chatId,'requested',isFoodAgentIntent(question)?'Pedido de operação recebido':'Consulta solicitada');
    setPrompt('');setError('');setBusy(true);setProposal(null);setReplyInfo(null);
    const wantsAction=isFoodAgentIntent(question);
    setAgentStage(wantsAction?'planning':'reading');
    try{
      if(wantsAction){
        const result=await planFoodAgent(fetch,company,branchId,question,controller.signal);
        if(controller.signal.aborted)return;
        if(result.status==='approval_required'){
          setProposal(result);
          record(chatId,'approval','Operação preparada: aguardando confirmação humana');
          void reloadAudit();
          appendMessage(chatId,{role:'model',text:'Preparei a proposta abaixo. Revise os dados antes de aprovar. Nenhuma alteração foi executada.'});
        }else{
          record(chatId,'responded','O agente pediu informações adicionais');
          appendMessage(chatId,{role:'model',text:result.message});
        }
      }else{
        const reply=await askPlanoraAI(fetch,company,branchId,question,history,controller.signal);
        if(controller.signal.aborted)return;
        appendMessage(chatId,{role:'model',text:reply.answer});
        record(chatId,'responded',reply.plan.capabilities.map(capability=>capability.label).join(' · ').slice(0,160));
        setReplyInfo(reply);
      }
    }catch(reason){
      if(controller.signal.aborted)return;
      record(chatId,'failed','A consulta não pôde ser concluída');
      const agent=reason instanceof FoodAgentError?reason:null;
      setError(agent?(agent.code==='AI_QUOTA_EXCEEDED'?'A cota diária de IA da unidade foi atingida.'
        :agent.code==='FORBIDDEN'?'Você não possui permissão para cadastrar produtos nesta unidade.'
        :agent.code==='AI_NOT_CONFIGURED'?'Configure a chave Gemini no servidor.'
        :agent.code==='AI_BUSY'?'O agente está ocupado. Aguarde e tente novamente.'
        :agent.code==='AI_SENSITIVE_INPUT'?'Remova dados pessoais e credenciais da solicitação.'
        :'Não foi possível preparar a proposta. Nenhuma operação foi executada.'):messageFor(reason));
    }finally{
      if(requestRef.current===controller){requestRef.current=null;setBusy(false);setAgentStage('idle');}
    }
  }
  async function confirm(){
    if(!proposal||busy||!branchId)return;
    const controller=new AbortController();
    const chatId=activeId;
    requestRef.current=controller;setBusy(true);setAgentStage('executing');setError('');
    record(chatId,'requested','Aprovação enviada: confirmando no servidor');
    try{
      const result=await executeFoodAgent(fetch,company,branchId,proposal.token,controller.signal);
      if(controller.signal.aborted)return;
      const subject=result.action==='food.product.create'?result.product.name:
        result.action==='food.table.create'?result.table.name:result.item.name;
      const kind=result.action==='food.product.create'?'Produto':
        result.action==='food.table.create'?'Mesa':'Insumo';
      appendMessage(chatId,{role:'model',text:result.replayed
        ? 'Essa aprovação já foi executada. Nenhum registro duplicado foi criado.'
        : kind+' '+subject+' cadastrado com sucesso nesta unidade.'});
      record(chatId,'completed',result.replayed?'Aprovação repetida: registro já existente':kind+' cadastrado com sucesso');
      void reloadAudit();
      setProposal(null);
    }catch(reason){
      if(controller.signal.aborted)return;
      record(chatId,'failed','Não foi possível confirmar o resultado do cadastro');
      setError(reason instanceof FoodAgentError && reason.code==='AGENT_PROPOSAL_INVALID'
        ? 'Esta proposta expirou ou não pertence à sessão atual. Solicite uma nova proposta.'
        : 'Não foi possível confirmar o resultado. Reenvie esta mesma aprovação para evitar duplicação.');
    }finally{
      if(requestRef.current===controller){requestRef.current=null;setBusy(false);setAgentStage('idle');}
    }
  }
  function rejectProposal(){
    setProposal(null);setAgentStage('idle');
    record(activeId,'rejected','Aprovação descartada sem alteração');
    appendMessage(activeId,{role:'model',text:'Proposta descartada. Nenhum cadastro foi executado.'});
  }
  return <div className="pai">
    <section className="pai-hero">
      <div className="pai-hero-head">
        <div className="pai-symbol" aria-hidden="true"><Sparkle size={31} weight="fill"/></div>
        <div><span className="pai-eyebrow">PLANORA AGENT · GEMINI</span><h1>Uma ideia. Uma ação.</h1>
          <p>Consulte dados, prepare tarefas e aprove ações sem sair da conversa.</p></div>
      </div>
      <div className="pai-hero-badges"><span><ShieldCheck size={17}/> Permissões por unidade</span><span><Lock size={17}/> Ações só com confirmação</span><span><Lightning size={17}/> Ferramentas protegidas no backend</span></div>
    </section>

    <div className={'pai-layout pai-hub-layout '+(railOpen?'':'is-rail-collapsed')}>
      <AIHubSidebar domain="food" open={railOpen} onToggle={()=>setRailOpen(v=>!v)}
        chats={hub.chats} activeId={activeId} onNewChat={newConversation} onOpenChat={openConversation}
        onPrompt={pickPrompt} disabled={busy&&agentStage==='executing'}
        prompts={starterQuestions} tools={foodTools} auditEvents={auditEvents} onAuditRefresh={()=>void reloadAudit()}
        workflowPanel={<FoodAgentWorkflows company={company} branchId={branchId}/>}/>
      <section className="pai-chat" aria-label="Conversa com Planora AI">
        <header className="pai-chat-header">
          <div className="pai-assistant-name"><span className="pai-agent-orbit"><Robot size={19}/></span><div><strong>Planora Agent</strong><small>Consulta, planeja e executa com aprovação</small></div></div>
          <div className="pai-header-actions">
            <Label className="pai-branch-label">Unidade
              <NativeSelect value={branchId} disabled={loadingBranches||busy||branches.length===0}
                onChange={event=>changeBranch(event.target.value)}>
                {branches.length===0&&<option value="">{loadingBranches?'Carregando…':'Sem unidades'}</option>}
                {branches.map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </NativeSelect>
            </Label>
            <Button type="button" aria-label="Limpar conversa" title="Limpar conversa atual" disabled={busy&&agentStage==='executing'} onClick={clear} className="pai-quiet-button" variant="ghost"><Trash size={18}/></Button>
          </div>
        </header>
        {branchError&&<p className="pai-error" role="alert">{branchError} <Button type="button" onClick={()=>setRevision(r=>r+1)} variant="ghost"><ArrowClockwise size={15}/> Recarregar</Button></p>}
        <div className="pai-thread" role="log" aria-live="polite" aria-relevant="additions text">
          {messages.length===0&&<div className="pai-empty">
            <div className="pai-empty-logo"><Sparkle size={28} weight="fill"/></div>
            <h2>O que vamos resolver?</h2>
            <p>Consulte mesas e indicadores ou peça para cadastrar um produto. O agente prepara uma prévia para você aprovar. Pode cadastrar produtos, mesas ou itens de estoque.</p>
            <div className="pai-suggestions">{starterQuestions.map(question=>
              <Button key={question} type="button" onClick={()=>setPrompt(question)} disabled={!branchId||busy} variant="ghost">{question}</Button>)}</div>
          </div>}
          {messages.map((msg,index)=><div key={index} className={`pai-message ${msg.role==='user'?'is-user':'is-ai'}`}>
            <span className="pai-message-avatar" aria-hidden="true">{msg.role==='model'?<Sparkle size={16}/>:<span>EU</span>}</span>
            <div className="pai-message-bubble"><small>{msg.role==='model'?'Planora AI':'Você'}</small><p>{msg.text}</p></div>
          </div>)}
          {busy&&<div className="pai-thinking pai-agent-thinking" role="status"><span className="pai-agent-pulse"><Sparkle size={15}/></span><span>{agentStage==='executing'?'Executando a ação aprovada…':agentStage==='planning'?'Preparando proposta e verificando permissões…':'Consultando os dados permitidos…'}<span className="pai-agent-dots" aria-hidden="true"><i/><i/><i/></span></span></div>}
          {proposal&&<FoodAgentActionCard proposal={proposal} busy={busy} onConfirm={()=>void confirm()} onReject={rejectProposal}/>}
          <div ref={messagesEnd}/>
        </div>
        {error&&<div className="pai-error" role="alert">{error}</div>}
        <div className="pai-composer-wrap">
          <Label className="pai-consent"><Checkbox checked={consent} onCheckedChange={checked=>setConsent(checked===true)}/>
            <span>Autorizo o envio da minha pergunta e de um resumo limitado da unidade ao Google Gemini. Evite inserir dados pessoais.</span></Label>
          <form className="pai-composer" onSubmit={event=>{event.preventDefault();void send(prompt);}}>
            <Label className="pai-sr" htmlFor="pai-question">Sua pergunta</Label>
            <Textarea ref={composerRef} id="pai-question" value={prompt} onChange={event=>setPrompt(event.target.value)}
              onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();void send(prompt);}}}
              rows={2} maxLength={2400} placeholder="Pergunte ao Planora AI…"
              disabled={!branchId||loadingBranches||busy}/>
            {busy&&agentStage==='executing'?<Button className="pai-send-button" type="button" disabled variant="ghost">Confirmando…</Button>:busy?<Button className="pai-send-button" type="button" onClick={stop} aria-label="Cancelar resposta" variant="ghost">Parar</Button>:
              <Button className="pai-send-button" type="submit" disabled={!consent||!branchId||!prompt.trim()} aria-label="Enviar pergunta" variant="ghost"><PaperPlaneTilt size={20} weight="fill"/></Button>}
          </form>
          <p className="pai-composer-note"><kbd>Alt + K</kbd> para escrever. O Agent cria produtos, mesas e insumos somente após sua confirmação. Pagamentos e ajustes de saldo não são executados.</p>
        </div>
      </section>
      <aside className="pai-side" aria-label="Capacidades e segurança">
        <section className="pai-side-card"><span className="pai-side-kicker"><Sparkle size={16}/> Inteligência contextual</span>
          <h2>Seu ERP, em movimento.</h2>
          <p>As consultas respeitam seu acesso. Cadastros de produtos, mesas e insumos usam prévia assinada, aprovação humana e revalidação das permissões.</p>
          <div className="pai-capabilities"><span>Cadastros supervisionados de produtos, mesas e insumos</span><span>Mesas e atendimento</span><span>Cardápio e preços</span><span>Estoque mínimo para gestores</span><span>Caixa manual para gestores</span></div>
        </section>
        <section className="pai-side-card is-security"><span className="pai-side-kicker"><ShieldCheck size={16}/> Segurança primeiro</span>
          <h2>Você continua no controle.</h2>
          <p>A chave do Gemini fica exclusivamente no servidor. Permissões e limites são verificados no PostgreSQL antes de cada consulta.</p>
          {replyInfo&&<div className="pai-context-foot">
            <span>Modelo: <strong>{replyInfo.model}</strong></span>
            <span>Perfil: <strong>{replyInfo.role==='manager'?'Gestão':'Atendimento'}</strong></span>
            <span>Cota restante: <strong>{replyInfo.remainingToday}</strong></span><span>Consumo: <strong>{tokenUsageLabel(replyInfo.tokenUsage)}</strong></span>
            <span>Dados conferidos às <strong>{formatDate(replyInfo.contextAsOf)}</strong></span>
            <div className="pai-evidence" aria-label="Evidências verificadas">
              <strong>Ferramentas de leitura usadas</strong>
              {replyInfo.plan.capabilities.map(skill=><small key={skill.id}>✓ {skill.label}</small>)}
              {replyInfo.evidence.map(note=><small key={note}>• {note}</small>)}
              {replyInfo.plan.actionRequested&&<small className="pai-action-warning">Sua solicitação inclui uma ação. Nenhuma alteração foi executada. Use a tela do ERP para confirmar a operação.</small>}
            </div>
          </div>}
        </section>
        <p className="pai-side-footnote">Chat temporário em memória. Cadastros aprovados ficam no banco com autor e chave de idempotência. Auditoria de operações e monitores automáticos na lateral.</p>
      </aside>
    </div>
  </div>;
}
