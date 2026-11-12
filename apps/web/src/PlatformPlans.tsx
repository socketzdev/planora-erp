import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Icon} from './PlatformNavigation';
import {CommercialPlansError,getCommercialPlans,saveCommercialPlan,type CommercialPlan,type PlanDraft,type PlanSnapshot,type PlanState} from './platform-plans.mjs';

const labels:Record<PlanState,string>={draft:'Rascunho',published:'Publicado',archived:'Arquivado'};
const newPlan=():PlanDraft=>({id:null,code:'',name:'',description:'',priceCents:0,billingPeriod:'monthly',state:'draft',expectedVersion:0});
const reais=(cents:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
const timestamp=(value:string)=>new Date(value).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
const displayPrice=(cents:number)=>(cents/100).toFixed(2).replace('.',',');
function priceToCents(value:string):number|null {
  const matched=/^(0|[1-9][0-9]{0,6})(?:[,.]([0-9]{1,2}))?$/.exec(value.trim());
  if(!matched)return null;
  const cents=Number(matched[1])*100+Number((matched[2]??'').padEnd(2,'0'));
  return cents<=100000000?cents:null;
}
export default function PlatformPlans({viewerId,canManage,onAccessChange}:{
  viewerId:string;canManage:boolean;onAccessChange:()=>void;
}){
  const [data,setData]=useState<PlanSnapshot|null>(null);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [revision,setRevision]=useState(0);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [query,setQuery]=useState('');
  const [state,setState]=useState<'all'|PlanState>('all');
  const [draft,setDraft]=useState<PlanDraft|null>(null);
  const [price,setPrice]=useState('0,00');
  const [formError,setFormError]=useState('');
  const request=useRef<{payload:string;key:string}|null>(null);
  const accessChange=useRef(onAccessChange);accessChange.current=onAccessChange;

  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setError('');
    getCommercialPlans(fetch,controller.signal).then(result=>{
      if(controller.signal.aborted)return;
      setData(result);
    }).catch(reason=>{
      if(controller.signal.aborted)return;
      if(reason instanceof CommercialPlansError&&[401,403,428].includes(reason.status)){
        setData(null);accessChange.current();return;
      }
      setError('Não foi possível carregar os planos comerciais.');
    }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[viewerId,revision]);
  useEffect(()=>{
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible'&&!draft)setRevision(value=>value+1);},60000);
    return ()=>window.clearInterval(timer);
  },[draft]);

  const plans=(data?.plans??[]).filter(plan=>(state==='all'||plan.state===state)
    &&(!query.trim()||[plan.name,plan.code,plan.description].some(value=>value.toLocaleLowerCase('pt-BR')
      .includes(query.trim().toLocaleLowerCase('pt-BR')))));
  function create(){
    setDraft(newPlan());setPrice('0,00');setFormError('');setNotice('');request.current=null;
  }
  function edit(plan:CommercialPlan){
    setDraft({id:plan.id,code:plan.code,name:plan.name,description:plan.description,priceCents:plan.priceCents,
      billingPeriod:plan.billingPeriod,state:plan.state,expectedVersion:plan.version});
    setPrice(displayPrice(plan.priceCents));setFormError('');setNotice('');request.current=null;
  }
  function cancel(){setDraft(null);setFormError('');request.current=null;}
  async function submit(event:FormEvent){
    event.preventDefault();
    if(!draft||saving||!canManage)return;
    const cents=priceToCents(price);
    if(cents===null){setFormError('Informe um valor em reais de 0 a 1.000.000,00.');return;}
    const payload={...draft,priceCents:cents};
    const encoded=JSON.stringify(payload);
    if(!request.current||request.current.payload!==encoded)request.current={payload:encoded,key:crypto.randomUUID()};
    setSaving(true);setFormError('');setNotice('');
    try {
      const result=await saveCommercialPlan(fetch,payload,viewerId,request.current.key);
      request.current=null;setDraft(null);
      setNotice(result.replayed?'Alteração já registrada. Estado recuperado.':'Plano comercial salvo com sucesso.');
      setRevision(value=>value+1);
    } catch(reason){
      if(reason instanceof CommercialPlansError&&[401,403,428].includes(reason.status)){
        setDraft(null);accessChange.current();return;
      }
      if(reason instanceof CommercialPlansError&&['VERSION_CONFLICT','PLAN_CONFLICT','IDEMPOTENCY_CONFLICT'].includes(reason.code)){
        setFormError(reason.code==='VERSION_CONFLICT'
          ? 'Outra edição alterou este plano. Atualize a lista e revise antes de salvar novamente.'
          : reason.code==='PLAN_CONFLICT'?'Este código já pertence a outro plano.':'A mesma chave foi usada com dados diferentes. Revise o formulário.');
      }else{
        setFormError('Falha de conexão ao salvar. Reenvie sem alterar os campos para reutilizar a mesma tentativa.');
      }
    }finally{setSaving(false);}
  }
  return <>
    <header className="platform-intro platform-plans-intro">
      <div><p className="platform-eyebrow">COMERCIAL · PLANOS</p><h1>Planos do Planora</h1>
        <p>Configure ofertas e preços por período. Nenhum valor aqui representa cobrança ou receita recebida.</p></div>
      <div className="platform-plans-actions">
        <button type="button" className="company-secondary-button" disabled={loading} onClick={()=>setRevision(value=>value+1)}>
          <Icon name="activity"/>{loading?'Atualizando…':'Atualizar'}
        </button>
        {canManage&&<button type="button" className="company-primary-button" onClick={create}><Icon name="package"/>Novo plano</button>}
      </div>
    </header>
    {error&&<p className="platform-ops-error" role="alert">{error} <button type="button" onClick={()=>setRevision(value=>value+1)}>Tentar novamente</button></p>}
    {notice&&<p className="platform-ops-feedback" role="status">{notice}</p>}
    {data&&<div className="platform-plans-stats">
      {([{key:'total',name:'Planos cadastrados'},{key:'published',name:'Publicados'},
        {key:'draft',name:'Rascunhos'},{key:'archived',name:'Arquivados'}] as const).map(({key,name})=>
        <article key={key} className="platform-plans-stat"><small>{name}</small><strong>{new Intl.NumberFormat('pt-BR').format(data.summary[key])}</strong></article>)}
    </div>}
    {draft&&<section className="platform-plans-editor" aria-labelledby="platform-plan-editor-title">
      <div className="platform-plans-editor-heading"><div><p className="platform-eyebrow">CADASTRO AUDITADO</p>
        <h2 id="platform-plan-editor-title">{draft.id?'Editar plano':'Novo plano'}</h2>
        <p>As alterações são versionadas. O preço informado não gera cobrança.</p></div>
        <button type="button" onClick={cancel} className="platform-plans-close" aria-label="Fechar formulário">×</button>
      </div>
      <form onSubmit={event=>void submit(event)} className="platform-plans-form">
        <label>Nome do plano
          <input value={draft.name} required minLength={2} maxLength={80} onChange={event=>setDraft({...draft,name:event.target.value})}
            placeholder="Ex.: Food Essencial" disabled={saving}/>
        </label>
        <label>Código único
          <input value={draft.code} required minLength={2} maxLength={40} pattern="[a-z0-9]+(-[a-z0-9]+)*"
            placeholder="food-essencial" disabled={saving} onChange={event=>setDraft({...draft,code:event.target.value})}/>
        </label>
        <label>Preço em R$
          <input value={price} required inputMode="decimal" placeholder="99,90" disabled={saving} onChange={event=>setPrice(event.target.value)} />
        </label>
        <label>Periodicidade
          <select value={draft.billingPeriod} disabled={saving}
            onChange={event=>setDraft({...draft,billingPeriod:event.target.value as PlanDraft['billingPeriod']})}>
            <option value="monthly">Mensal</option><option value="yearly">Anual</option>
          </select>
        </label>
        <label>Estado
          <select value={draft.state} disabled={saving}
            onChange={event=>setDraft({...draft,state:event.target.value as PlanState})}>
            <option value="draft">Rascunho</option><option value="published">Publicado</option><option value="archived">Arquivado</option>
          </select>
        </label>
        <label className="platform-plans-wide">Descrição
          <textarea rows={3} maxLength={500} value={draft.description} disabled={saving}
            onChange={event=>setDraft({...draft,description:event.target.value})}
            placeholder="O que está incluído no plano?"/>
        </label>
        <div className="platform-plans-wide">
          {formError&&<p className="platform-ops-error" role="alert">{formError}</p>}
          <p className="platform-plans-disclaimer">Não habilita módulos automaticamente nem confirma pagamento. O catálogo é administrativo e o vínculo comercial será tratado separadamente.</p>
          <div className="platform-plans-form-actions">
            <button type="button" className="company-secondary-button" disabled={saving} onClick={cancel}>Cancelar</button>
            <button type="submit" className="company-primary-button" disabled={saving}>{saving?'Salvando…':'Salvar plano'}</button>
          </div>
        </div>
      </form>
    </section>}
    <section className="platform-plans-board">
      <div className="platform-plans-board-heading"><div><p className="platform-eyebrow">CATÁLOGO COMERCIAL</p>
        <h2>Ofertas cadastradas</h2></div>
        <div className="platform-plans-filters">
          <label className="platform-plans-search"><Icon name="search"/>
            <span className="sr-only">Buscar plano por nome ou código</span>
            <input placeholder="Buscar planos…" value={query} onChange={event=>setQuery(event.target.value)} maxLength={100}/>
          </label>
          <select value={state} aria-label="Filtrar estado do plano" onChange={event=>setState(event.target.value as typeof state)}>
            <option value="all">Todos</option><option value="published">Publicados</option>
            <option value="draft">Rascunhos</option><option value="archived">Arquivados</option>
          </select>
        </div>
      </div>
      {!data&&!error?<div className="platform-ops-empty" role="status">Carregando o catálogo comercial…</div>
        :data&&!plans.length?<div className="platform-ops-empty"><span className="platform-ops-empty-icon"><Icon name="package"/></span>
          <strong>{data.plans.length?'Nenhum plano neste filtro':'Ainda não existem planos comerciais'}</strong>
          <p>{data.plans.length?'Experimente outra busca.':'Cadastre um plano para começar. Ele permanecerá sem cobrança automática.'}</p>
        </div>:<div className="platform-plans-grid">{plans.map(plan=><article className="platform-plan-card" key={plan.id}>
          <div className="platform-plan-card-top"><span className="platform-plan-icon"><Icon name="layers"/></span>
            <span className={`platform-plan-status is-${plan.state}`}>{labels[plan.state]}</span></div>
          <h3>{plan.name}</h3><small className="platform-plan-code">{plan.code}</small>
          <div className="platform-plan-price"><strong>{reais(plan.priceCents)}</strong>
            <span>/{plan.billingPeriod==='monthly'?'mês':'ano'}</span></div>
          <p className="platform-plan-description">{plan.description||'Sem descrição cadastrada.'}</p>
          <div className="platform-plan-card-footer"><small>Versão {plan.version} · {timestamp(plan.updatedAt)}</small>
            {canManage&&<button type="button" className="company-secondary-button" onClick={()=>edit(plan)}>
              <Icon name="settings"/> Editar</button>}</div>
        </article>)}</div>}
      {data&&<footer className="platform-plans-footnote">
        Exibindo {plans.length} dos {Math.min(data.summary.total,250)} planos mais recentemente alterados.
        {data.summary.total>250?' Há mais registros no banco. Use um sistema de paginação antes de um catálogo maior.':''}
      </footer>}
    </section>
    {data&&<section className="platform-plans-events">
      <div className="platform-plans-board-heading"><div><p className="platform-eyebrow">AUDITORIA COMERCIAL</p>
        <h2>Alterações recentes</h2></div></div>
      {data.events.length?<ol>{data.events.map(event=><li key={event.id}>
        <span className="platform-plan-event-symbol"><Icon name="activity"/></span>
        <div><strong>{event.action==='created'?'Plano cadastrado':'Plano atualizado'} · {event.planName}</strong>
          <small>Versão {event.version} · {timestamp(event.changedAt)}</small></div>
      </li>)}</ol>:<div className="platform-ops-empty">Nenhuma alteração comercial registrada.</div>}
    </section>}
  </>;
}
