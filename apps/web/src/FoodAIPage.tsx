import {tokenUsageLabel} from './ai-token-usage.mjs';
import { useEffect,useRef,useState } from 'react';
import { Sparkle,PaperPlaneTilt,ShieldCheck,Lock,Trash,Robot,ArrowClockwise,Lightning } from '@phosphor-icons/react';
import type {FoodCompany} from './food-company-access.mjs';
import {getFoodBranches,type FoodBranch} from './food-tables-api.mjs';
import {askPlanoraAI,PlanoraAIError,type AIMessage,type AIReply} from './planora-ai-api.mjs';
import {planFoodAgent,executeFoodAgent,isFoodAgentIntent,FoodAgentError,type AgentPlan} from './food-agent-api.mjs';
import FoodAgentActionCard from './FoodAgentActionCard';
import './styles/food/planora-ai.css';

const starterQuestions=[
  'Quais mesas precisam de atenção agora?',
  'Resuma o cardápio desta unidade.',
  'Quais são as prioridades da operação?',
  'Cadastre uma pizza Margherita por R$ 49,90 na categoria Pizzas'
];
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
  const [messages,setMessages]=useState<AIMessage[]>([]);
  const [prompt,setPrompt]=useState('');
  const [consent,setConsent]=useState(false);
  const [replyInfo,setReplyInfo]=useState<AIReply|null>(null);
  const [proposal,setProposal]=useState<Extract<AgentPlan,{status:'approval_required'}>|null>(null);
  const [agentStage,setAgentStage]=useState<'idle'|'planning'|'reading'|'executing'>('idle');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [revision,setRevision]=useState(0);
  const requestRef=useRef<AbortController|null>(null);
  const messagesEnd=useRef<HTMLDivElement>(null);
  const scope=`${company.tenantId}:${company.id}`;
  useEffect(()=>{
    requestRef.current?.abort();
    setMessages([]);setReplyInfo(null);setProposal(null);setAgentStage('idle');setPrompt('');setError('');setConsent(false);setBranchId('');setBranches([]);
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
  useEffect(()=>{messagesEnd.current?.scrollIntoView({behavior:'smooth',block:'end'});},[messages,busy]);
  function clear(){
    requestRef.current?.abort();requestRef.current=null;
    setMessages([]);setPrompt('');setReplyInfo(null);setProposal(null);setAgentStage('idle');setBusy(false);setError('');
  }
  async function send(text:string){
    const question=text.trim();
    if(!branchId||busy||!consent||!question||question.length>2400)return;
    const controller=new AbortController();
    requestRef.current=controller;
    const history=messages.slice(-6).map(item=>({role:item.role,text:item.text.slice(-1200)}));
    setMessages(prev=>[...prev,{role:'user',text:question}]);
    setPrompt('');setError('');setBusy(true);setProposal(null);setReplyInfo(null);
    const wantsAction=isFoodAgentIntent(question);
    setAgentStage(wantsAction?'planning':'reading');
    try{
      if(wantsAction){
        const result=await planFoodAgent(fetch,company,branchId,question,controller.signal);
        if(controller.signal.aborted)return;
        if(result.status==='approval_required'){
          setProposal(result);
          setMessages(prev=>[...prev,{role:'model',text:'Preparei a proposta abaixo. Revise os dados antes de aprovar. Nenhuma alteração foi executada.'}]);
        }else setMessages(prev=>[...prev,{role:'model',text:result.message}]);
      }else{
        const reply=await askPlanoraAI(fetch,company,branchId,question,history,controller.signal);
        if(controller.signal.aborted)return;
        setMessages(prev=>[...prev,{role:'model',text:reply.answer}]);
        setReplyInfo(reply);
      }
    }catch(reason){
      if(controller.signal.aborted)return;
      const agent=reason instanceof FoodAgentError?reason:null;
      setError(agent?(agent.code==='AI_QUOTA_EXCEEDED'?'A cota diária de IA da unidade foi atingida.'
        :agent.code==='FORBIDDEN'?'Você não possui permissão para cadastrar produtos nesta unidade.'
        :agent.code==='AI_NOT_CONFIGURED'?'Configure a chave Gemini no servidor.'
        :agent.code==='AI_BUSY'?'O agente está ocupado. Aguarde e tente novamente.'
        :agent.code==='AI_SENSITIVE_INPUT'?'Remova dados pessoais e credenciais da solicitação.'
        :'Não foi possível preparar a proposta. Nenhum produto foi cadastrado.'):messageFor(reason));
    }finally{
      if(requestRef.current===controller){requestRef.current=null;setBusy(false);setAgentStage('idle');}
    }
  }
  async function confirm(){
    if(!proposal||busy||!branchId)return;
    const controller=new AbortController();
    requestRef.current=controller;setBusy(true);setAgentStage('executing');setError('');
    try{
      const result=await executeFoodAgent(fetch,company,branchId,proposal.token,controller.signal);
      if(controller.signal.aborted)return;
      setMessages(prev=>[...prev,{role:'model',text:result.replayed
        ? 'Essa aprovação já foi executada. Nenhum produto duplicado foi criado.'
        : 'Produto '+result.product.name+' cadastrado com sucesso no cardápio desta unidade.'}]);
      setProposal(null);
    }catch(reason){
      if(controller.signal.aborted)return;
      setError(reason instanceof FoodAgentError && reason.code==='AGENT_PROPOSAL_INVALID'
        ? 'Esta proposta expirou ou não pertence à sessão atual. Solicite uma nova proposta.'
        : 'O resultado do cadastro não foi confirmado. Reenvie a mesma aprovação para evitar duplicação.');
    }finally{
      if(requestRef.current===controller){requestRef.current=null;setBusy(false);setAgentStage('idle');}
    }
  }
  function rejectProposal(){
    setProposal(null);setAgentStage('idle');
    setMessages(prev=>[...prev,{role:'model',text:'Proposta descartada. Nenhum produto foi cadastrado.'}]);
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

    <div className="pai-layout">
      <section className="pai-chat" aria-label="Conversa com Planora AI">
        <header className="pai-chat-header">
          <div className="pai-assistant-name"><span className="pai-agent-orbit"><Robot size={19}/></span><div><strong>Planora Agent</strong><small>Consulta, planeja e executa com aprovação</small></div></div>
          <div className="pai-header-actions">
            <label className="pai-branch-label">Unidade
              <select value={branchId} disabled={loadingBranches||busy||branches.length===0}
                onChange={event=>{clear();setBranchId(event.target.value);}}>
                {branches.length===0&&<option value="">{loadingBranches?'Carregando…':'Sem unidades'}</option>}
                {branches.map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
            </label>
            <button type="button" aria-label="Limpar conversa" title="Limpar conversa" onClick={clear} className="pai-quiet-button"><Trash size={18}/></button>
          </div>
        </header>
        {branchError&&<p className="pai-error" role="alert">{branchError} <button type="button" onClick={()=>setRevision(r=>r+1)}><ArrowClockwise size={15}/> Recarregar</button></p>}
        <div className="pai-thread" role="log" aria-live="polite" aria-relevant="additions text">
          {messages.length===0&&<div className="pai-empty">
            <div className="pai-empty-logo"><Sparkle size={28} weight="fill"/></div>
            <h2>O que vamos resolver?</h2>
            <p>Consulte mesas e indicadores ou peça para cadastrar um produto. O agente prepara uma prévia para você aprovar.</p>
            <div className="pai-suggestions">{starterQuestions.map(question=>
              <button key={question} type="button" onClick={()=>setPrompt(question)} disabled={!branchId||busy}>{question}</button>)}</div>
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
          <label className="pai-consent"><input type="checkbox" checked={consent} onChange={event=>setConsent(event.target.checked)}/>
            <span>Autorizo o envio da minha pergunta e de um resumo limitado da unidade ao Google Gemini. Evite inserir dados pessoais.</span></label>
          <form className="pai-composer" onSubmit={event=>{event.preventDefault();void send(prompt);}}>
            <label className="pai-sr" htmlFor="pai-question">Sua pergunta</label>
            <textarea id="pai-question" value={prompt} onChange={event=>setPrompt(event.target.value)}
              onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();void send(prompt);}}}
              rows={2} maxLength={2400} placeholder="Pergunte ao Planora AI…"
              disabled={!branchId||loadingBranches||busy}/>
            {busy&&agentStage==='executing'?<button className="pai-send-button" type="button" disabled>Confirmando…</button>:busy?<button className="pai-send-button" type="button" onClick={()=>{requestRef.current?.abort();setBusy(false);}} aria-label="Cancelar resposta">Parar</button>:
              <button className="pai-send-button" type="submit" disabled={!consent||!branchId||!prompt.trim()} aria-label="Enviar pergunta"><PaperPlaneTilt size={20} weight="fill"/></button>}
          </form>
          <p className="pai-composer-note">O Agent sugere e cadastra produtos após sua confirmação. Pagamentos e alterações administrativas não são executados.</p>
        </div>
      </section>
      <aside className="pai-side" aria-label="Capacidades e segurança">
        <section className="pai-side-card"><span className="pai-side-kicker"><Sparkle size={16}/> Inteligência contextual</span>
          <h2>Seu ERP, em movimento.</h2>
          <p>As consultas respeitam seu acesso. O cadastro de produtos usa prévia assinada, aprovação humana e revalidação das permissões.</p>
          <div className="pai-capabilities"><span>Cadastro de produto supervisionado</span><span>Mesas e atendimento</span><span>Cardápio e preços</span><span>Estoque mínimo para gestores</span><span>Caixa manual para gestores</span></div>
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
        <p className="pai-side-footnote">Chat temporário em memória. Produtos aprovados ficam registrados com autor e chave de idempotência no banco.</p>
      </aside>
    </div>
  </div>;
}
