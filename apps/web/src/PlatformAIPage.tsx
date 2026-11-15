import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {tokenUsageLabel} from './ai-token-usage.mjs';
import {useEffect,useRef,useState} from 'react';
import AIHubSidebar from './AIHubSidebar';
import {newHubConversation,addHubConversation,addHubMessage,addHubEvent,clearHubConversation,type HubConversation,type HubEventKind} from './ai-hub-sessions.mjs';
import {Sparkle,PaperPlaneTilt,ShieldCheck,Lock,Trash,Robot,Lightning,Buildings,ChartBar} from '@phosphor-icons/react';
import {askPlatformAI,PlatformAIError,type PlatformAIMessage,type PlatformAIReply} from './platform-ai-api.mjs';
import './styles/food/planora-ai.css';
import PlatformAIHandoff from './PlatformAIHandoff';

const suggestions=[
  'Quantas empresas estão ativas e quantas aguardam?',
  'Existe alguma falha importante no provisionamento?',
  'Resuma as prioridades operacionais da plataforma.',
  'Quais métricas do Superadmin precisam de atenção?'
];
const platformTools=[
  {title:'Empresas',description:'Resumo agregado de estados de empresas autorizadas.',mode:'read'},
  {title:'Provisionamento',description:'Análise de filas e possíveis falhas de provisionamento.',mode:'read'},
  {title:'Operações Superadmin',description:'Prévia guiada na tela administrativa, não executada pelo chat.',mode:'guided'}
] as const;
function translateError(error:unknown):string{
  if(!(error instanceof PlatformAIError))return 'Não foi possível consultar a inteligência da plataforma.';
  const reasons:Record<string,string>={
    AI_NOT_CONFIGURED:'A chave Gemini ainda não está configurada no backend. Defina GEMINI_API_KEY no servidor.',
    AI_QUOTA_EXCEEDED:'Cota segura atingida. Aguarde o próximo período.',
    AI_PROVIDER_RATE_LIMIT:'O provedor limitou as chamadas. Tente novamente depois.',
    AI_BUSY:'Já existe uma pergunta em andamento ou o serviço está ocupado.',
    AI_CONTENT_BLOCKED:'O provedor bloqueou a resposta. Reformule a pergunta.',
    AI_INVALID_RESPONSE:'Resposta inválida do modelo. Nenhuma operação foi executada.',
    AI_INCOMPLETE_RESPONSE:'O Gemini interrompeu a resposta. Reformule ou tente novamente.',
    AI_SENSITIVE_INPUT:'Remova e-mails, documentos, chaves e senhas antes de enviar ao Gemini.',
    AI_CONSENT_REQUIRED:'É necessário autorizar o envio de dados limitados ao Gemini.',
    FORBIDDEN:'Seu perfil não tem permissão para analisar estas operações.',
    UNAUTHENTICATED:'Sessão expirada. Entre novamente no Superadmin.',
    MFA_REQUIRED:'A confirmação MFA expirou. Valide seu autenticador e tente novamente.'
  };
  return reasons[error.code]??'Falha na conexão com o Gemini. Os dados da plataforma não foram alterados.';
}

export default function PlatformAIPage({onAccessChange}:{onAccessChange:()=>void}){
  const [hub,setHub]=useState<{activeId:string;chats:HubConversation[]}>(()=>{
    const id=crypto.randomUUID();return {activeId:id,chats:[newHubConversation(id)]};
  });
  const [railOpen,setRailOpen]=useState(()=>window.matchMedia('(min-width:761px)').matches);
  const activeId=hub.activeId;
  const messages:PlatformAIMessage[]=hub.chats.find(chat=>chat.id===activeId)?.messages??[];
  const appendMessage=(id:string,message:PlatformAIMessage)=>setHub(prev=>({...prev,chats:addHubMessage(prev.chats,id,message)}));
  const record=(id:string,kind:HubEventKind,label:string)=>setHub(prev=>({...prev,chats:addHubEvent(prev.chats,id,{kind,label})}));
  const [prompt,setPrompt]=useState('');
  const [consent,setConsent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [reply,setReply]=useState<PlatformAIReply|null>(null);
  const request=useRef<AbortController|null>(null);
  const bottom=useRef<HTMLDivElement>(null);
  const composerRef=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    bottom.current?.scrollIntoView({behavior:reduced?'auto':'smooth',block:'end'});},[messages.length,busy]);
  useEffect(()=>{
    const onShortcut=(event:KeyboardEvent)=>{
      if(event.altKey&&!event.ctrlKey&&!event.metaKey&&event.key.toLowerCase()==='k'){
        event.preventDefault();composerRef.current?.focus();
      }
    };
    document.addEventListener('keydown',onShortcut);
    return()=>document.removeEventListener('keydown',onShortcut);
  },[]);
  function resetChatView(){
    request.current?.abort();request.current=null;
    setPrompt('');setBusy(false);setError('');setReply(null);
  }
  function clear(){
    resetChatView();
    setHub(prev=>({...prev,chats:clearHubConversation(prev.chats,prev.activeId)}));
  }
  function newConversation(){
    resetChatView();
    const id=crypto.randomUUID();
    setHub(prev=>({activeId:id,chats:addHubConversation(prev.chats,newHubConversation(id))}));
    composerRef.current?.focus();
  }
  function openConversation(id:string){
    if(id===hub.activeId||!hub.chats.some(chat=>chat.id===id))return;
    resetChatView();
    setHub(prev=>({...prev,activeId:id}));
    composerRef.current?.focus();
  }
  function pickPrompt(value:string){setPrompt(value);composerRef.current?.focus();}
  function stop(){
    const wasRunning=Boolean(request.current);
    request.current?.abort();request.current=null;
    if(wasRunning)record(activeId,'cancelled','Análise interrompida pelo usuário');
    setBusy(false);
  }
  async function send(raw:string){
    const message=raw.trim();
    if(busy||!consent||message.length<1||message.length>2400)return;
    const controller=new AbortController();
    const chatId=activeId;
    const history=messages.slice(-6).map(entry=>({role:entry.role,text:entry.text.slice(-1200)}));
    request.current=controller;
    appendMessage(chatId,{role:'user',text:message});
    record(chatId,'requested','Análise operacional solicitada');
    setPrompt('');setBusy(true);setError('');
    try{
      const data=await askPlatformAI(fetch,message,history,controller.signal);
      if(controller.signal.aborted)return;
      appendMessage(chatId,{role:'model',text:data.answer});
      record(chatId,'responded',data.plan.capabilities.map(capability=>capability.label).join(' · ').slice(0,160));
      setReply(data);
    }catch(reason){
      if(controller.signal.aborted)return;
      record(chatId,'failed','A análise não pôde ser concluída');
      setError(translateError(reason));
      if(reason instanceof PlatformAIError&&[401,403,428].includes(reason.status))onAccessChange();
    }finally{
      if(request.current===controller){request.current=null;setBusy(false);}
    }
  }
  return <div className="pai">
    <section className="pai-hero">
      <div className="pai-hero-head">
        <div className="pai-symbol" aria-hidden="true"><Sparkle size={31} weight="fill"/></div>
        <div><span className="pai-eyebrow">PLANORA AGENT · SUPERADMIN</span>
          <h1>Sua operação, mais clara.</h1>
          <p>Converse com a plataforma, acompanhe decisões e consulte dados autorizados sem sair do seu espaço de trabalho.</p></div>
      </div>
      <div className="pai-hero-badges"><span><ShieldCheck size={17}/> Sessão MFA validada</span>
        <span><Lock size={17}/> Exclusivamente leitura</span>
        <span><Lightning size={17}/> Dados reais do Superadmin</span></div>
    </section>
    <div className={'pai-layout pai-hub-layout '+(railOpen?'':'is-rail-collapsed')}>
      <AIHubSidebar domain="platform" open={railOpen} onToggle={()=>setRailOpen(v=>!v)}
        chats={hub.chats} activeId={activeId} onNewChat={newConversation} onOpenChat={openConversation}
        onPrompt={pickPrompt} disabled={false} prompts={suggestions} tools={platformTools}/>
      <section className="pai-chat" aria-label="Planora AI Superadmin">
        <header className="pai-chat-header">
          <div className="pai-assistant-name">
            <span className="pai-agent-orbit"><Robot size={19}/></span>
            <div><strong>Planora Agent</strong><small>Contexto e decisões supervisionadas</small></div>
          </div>
          <Button className="pai-quiet-button" type="button" onClick={clear} aria-label="Limpar conversa" variant="ghost"><Trash size={18}/></Button>
        </header>
        <div className="pai-thread" role="log" aria-live="polite" aria-relevant="additions text">
          {messages.length===0&&<div className="pai-empty">
            <div className="pai-empty-logo"><Sparkle weight="fill" size={28}/></div>
            <h2>Qual decisão vamos esclarecer?</h2>
            <p>Consulte apenas indicadores operacionais permitidos. Nenhuma empresa é criada, ativada ou editada por esta conversa.</p>
            <div className="pai-suggestions">{suggestions.map(question=><Button key={question} type="button" onClick={()=>setPrompt(question)} variant="ghost">{question}</Button>)}</div>
          </div>}
          {messages.map((message,index)=><div key={index} className={`pai-message ${message.role==='user'?'is-user':'is-ai'}`}>
            <span className="pai-message-avatar" aria-hidden="true">{message.role==='model'?<Sparkle size={16}/>:<span>EU</span>}</span>
            <div className="pai-message-bubble">
              <small>{message.role==='model'?'Planora AI':'Você'}</small><p>{message.text}</p>
            </div>
          </div>)}
          {busy&&<div className="pai-thinking pai-agent-thinking" role="status">
            <span className="pai-agent-pulse"><Sparkle size={15}/></span>
            <span>Analisando os indicadores autorizados…<span className="pai-agent-dots" aria-hidden="true"><i/><i/><i/></span></span></div>}
          <div ref={bottom}/>
        </div>
        {error&&<p className="pai-error" role="alert">{error}</p>}
        <div className="pai-composer-wrap">
          <Label className="pai-consent"><Checkbox checked={consent} onCheckedChange={checked=>setConsent(checked===true)}/>
            <span>Autorizo o envio da pergunta e de indicadores administrativos resumidos ao Google Gemini. Não inclua informações pessoais, chaves ou dados sensíveis.</span>
          </Label>
          <form className="pai-composer" onSubmit={event=>{event.preventDefault();void send(prompt);}}>
            <Label className="pai-sr" htmlFor="pai-admin-question">Perguntar sobre o Superadmin</Label>
            <Textarea ref={composerRef} id="pai-admin-question" maxLength={2400} rows={2} value={prompt} onChange={event=>setPrompt(event.target.value)}
              disabled={busy} placeholder="Ex.: Por que há empresas pendentes?"
              onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();void send(prompt);}}}/>
            {busy?<Button className="pai-send-button" type="button" onClick={stop} variant="ghost">Parar</Button>
              :<Button className="pai-send-button" type="submit" aria-label="Enviar ao Planora AI" disabled={!consent||!prompt.trim()} variant="ghost"><PaperPlaneTilt size={20} weight="fill"/></Button>}
          </form>
          <p className="pai-composer-note"><kbd>Alt + K</kbd> para escrever. Sugestões não executam provisionamento, alterações de contas, permissões ou pagamentos.</p>
        </div>
      </section>
      <aside className="pai-side">
        <section className="pai-side-card">
          <span className="pai-side-kicker"><Buildings size={16}/> Visão de operações</span>
          <h2>Plataforma sob controle.</h2>
          <p>O Planora envia somente totais agregados e uma amostra restrita de status dos jobs de provisionamento.</p>
          <div className="pai-capabilities"><span>Empresas ativas e pendentes</span><span>Fila de provisionamento</span><span>Falhas e prioridades</span><span>Processos manuais, sem gateway</span></div>
        </section>
        <section className="pai-side-card is-security">
          <span className="pai-side-kicker"><ShieldCheck size={16}/> Acesso controlado</span>
          <h2>Gestão continua humana.</h2>
          <p>MFA, papel Superadmin e cotas duráveis são aplicados antes de chamar o Gemini. A resposta não altera o banco.</p>
          {reply&&<div className="pai-context-foot"><span>Modelo <strong>{reply.model}</strong></span>
            <span>Cota restante <strong>{reply.remainingToday}</strong></span><span>Consumo <strong>{tokenUsageLabel(reply.tokenUsage)}</strong></span>
            <span>Modo <strong>Somente leitura</strong></span>
            <div className="pai-evidence" aria-label="Evidências verificadas">
              <strong>Habilidades consultadas</strong>
              {reply.plan.capabilities.map(skill=><small key={skill.id}>✓ {skill.label}</small>)}
              {reply.evidence.map(note=><small key={note}>• {note}</small>)}
              {reply.plan.actionRequested&&<small className="pai-action-warning">Operação identificada, mas nenhuma escrita foi feita. A execução exige uma etapa explícita e autorizada.</small>}
            </div>
          </div>}
        </section>
        <PlatformAIHandoff onAccessChange={onAccessChange}/>
        <div className="pai-side-footnote"><ChartBar size={16}/> O contexto é um recorte, não uma auditoria completa ou saldo financeiro.</div>
      </aside>
    </div>
  </div>;
}
