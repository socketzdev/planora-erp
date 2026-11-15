import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Icon} from './PlatformNavigation';
import {getCommercialPlans,type CommercialPlan} from './platform-plans.mjs';
import {CommercialContractsError,getCommercialContracts,saveCommercialContract,searchCompanyForContract,
  type CompanyChoice,type CompanyContract,type ContractDraft,type ContractSnapshot,type ContractStatus} from './platform-contracts.mjs';

const names:Record<ContractStatus|'expired',string>={
  proposed:'Proposta registrada',trial:'Teste cadastrado',expired:'Teste expirado',
  manual:'Acordo manual',cancelled:'Cancelado'
};
const date=(value:string)=>new Date(value).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
const money=(value:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value/100);
type Filter='all'|'attention'|'manual'|'trial'|'proposed';
const initial=():ContractDraft=>({tenantId:'',companyId:'',planId:'',status:'proposed',trialDays:null,expectedVersion:0});

export default function PlatformContracts({viewerId,canManage,onAccessChange}:{
  viewerId:string;canManage:boolean;onAccessChange:()=>void;
}){
  const [snapshot,setSnapshot]=useState<ContractSnapshot|null>(null);
  const [plans,setPlans]=useState<CommercialPlan[]>([]);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [revision,setRevision]=useState(0);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState<Filter>('all');
  const [draft,setDraft]=useState<ContractDraft|null>(null);
  const [companyName,setCompanyName]=useState('');
  const [companySearch,setCompanySearch]=useState('');
  const [choices,setChoices]=useState<CompanyChoice[]>([]);
  const [searchingCompanies,setSearchingCompanies]=useState(false);
  const [trialDays,setTrialDays]=useState('14');
  const [formError,setFormError]=useState('');
  const attempt=useRef<{payload:string;key:string}|null>(null);
  const accessChange=useRef(onAccessChange);accessChange.current=onAccessChange;

  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setError('');
    Promise.all([getCommercialContracts(fetch,controller.signal,100),getCommercialPlans(fetch,controller.signal)])
      .then(([contracts,catalog])=>{
        if(controller.signal.aborted)return;
        setSnapshot(contracts);setPlans(catalog.plans);
      }).catch(reason=>{
        if(controller.signal.aborted)return;
        if(reason instanceof CommercialContractsError&&[401,403,428].includes(reason.status)){
          accessChange.current();return;
        }
        setError('Não foi possível carregar os contratos comerciais e os planos.');
      }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[viewerId,revision]);

  useEffect(()=>{
    if(draft===null||draft.expectedVersion!==0)return;
    const controller=new AbortController();
    const timer=window.setTimeout(()=>{
      setSearchingCompanies(true);
      searchCompanyForContract(fetch,companySearch,controller.signal)
        .then(result=>{if(!controller.signal.aborted)setChoices(result);})
        .catch(()=>{if(!controller.signal.aborted)setChoices([]);})
        .finally(()=>{if(!controller.signal.aborted)setSearchingCompanies(false);});
    },250);
    return ()=>{window.clearTimeout(timer);controller.abort();};
  },[companySearch,draft!==null,draft?.expectedVersion]);

  useEffect(()=>{
    const timer=window.setInterval(()=>{
      if(document.visibilityState==='visible'&&!draft)setRevision(value=>value+1);
    },60000);
    return ()=>window.clearInterval(timer);
  },[draft]);

  const visible=(snapshot?.contracts??[]).filter(contract=>{
    const matches=filter==='all'||filter==='attention'&&['expired','cancelled'].includes(contract.effectiveStatus)
      ||filter==='manual'&&contract.status==='manual'
      ||filter==='trial'&&contract.status==='trial'
      ||filter==='proposed'&&contract.status==='proposed';
    const q=search.trim().toLocaleLowerCase('pt-BR');
    return matches&&(!q||[contract.companyName,contract.planName,contract.status]
      .some(text=>text.toLocaleLowerCase('pt-BR').includes(q)));
  });
  function create(){
    setDraft(initial());setCompanyName('');setTrialDays('14');setCompanySearch('');
    setChoices([]);setFormError('');setNotice('');attempt.current=null;
  }
  function edit(contract:CompanyContract){
    setDraft({tenantId:contract.tenantId,companyId:contract.companyId,planId:contract.planId,
      status:contract.status,trialDays:contract.status==='trial'?14:null,expectedVersion:contract.version});
    setCompanyName(contract.companyName);setTrialDays('14');
    setFormError('');setNotice('');attempt.current=null;
  }
  function close(){setDraft(null);setFormError('');attempt.current=null;}
  async function submit(event:FormEvent){
    event.preventDefault();
    if(!draft||saving||!canManage)return;
    const trial=draft.status==='trial'?Number(trialDays):null;
    const payload:ContractDraft={...draft,trialDays:trial};
    if(draft.status==='trial'&&(trial===null||!Number.isInteger(trial)||trial<1||trial>90)){
      setFormError('O período de teste deve ser de 1 a 90 dias.');return;
    }
    if(!draft.tenantId||!draft.companyId||!draft.planId){setFormError('Selecione uma empresa e um plano publicado.');return;}
    const encoded=JSON.stringify(payload);
    if(!attempt.current||attempt.current.payload!==encoded)attempt.current={payload:encoded,key:crypto.randomUUID()};
    setSaving(true);setFormError('');setNotice('');
    try {
      const result=await saveCommercialContract(fetch,payload,viewerId,attempt.current.key);
      attempt.current=null;setDraft(null);
      setNotice(result.replayed?'O vínculo já tinha sido registrado. Resultado recuperado.':'Acordo comercial registrado no banco com auditoria.');
      setRevision(value=>value+1);
    }catch(reason){
      if(reason instanceof CommercialContractsError&&[401,403,428].includes(reason.status)){
        setDraft(null);accessChange.current();return;
      }
      if(reason instanceof CommercialContractsError){
        if(reason.code==='VERSION_CONFLICT')setFormError('Esse contrato foi alterado. Atualize e revise os dados antes de tentar novamente.');
        else if(reason.code==='PLAN_UNAVAILABLE')setFormError('Selecione um plano publicado. Para cancelar, mantenha o plano original.');
        else if(reason.code==='COMPANY_NOT_FOUND')setFormError('Empresa não encontrada no cadastro.');
        else if(reason.code==='IDEMPOTENCY_CONFLICT')setFormError('Tentativa duplicada com dados diferentes. Revise a operação.');
        else setFormError('Não foi possível confirmar a gravação. Reenvie sem alterar os dados para recuperar a tentativa.');
      }else setFormError('Não foi possível confirmar a gravação. Revise a conexão antes de tentar novamente.');
    }finally{setSaving(false);}
  }

  const summary=snapshot?.summary;
  return <>
    <header className="platform-intro platform-contracts-heading">
      <div><p className="platform-eyebrow">COMERCIAL · VÍNCULOS</p><h1>Assinaturas e contratos</h1>
        <p>Vincule uma oferta à empresa, acompanhe testes e registre acordos manuais sem criar cobranças fictícias.</p></div>
      <div className="platform-contracts-actions">
        <Button className="company-secondary-button" type="button" onClick={()=>setRevision(value=>value+1)} disabled={loading} variant="ghost">
          <Icon name="activity"/>{loading?'Carregando…':'Atualizar'}</Button>
        {canManage&&<Button className="company-primary-button" type="button" onClick={create} variant="ghost"><Icon name="briefcase"/>Vincular contrato</Button>}
      </div>
    </header>
    {notice&&<p className="platform-ops-feedback" role="status">{notice}</p>}
    {error&&<p className="platform-ops-error" role="alert">{error} <Button type="button" onClick={()=>setRevision(value=>value+1)} variant="ghost">Atualizar</Button></p>}
    {summary&&<div className="platform-contracts-metrics">
      {([{label:'Empresas com contrato',value:summary.total,detail:'Vínculos comerciais'},
        {label:'Em teste',value:summary.trial,detail:'Testes ainda no prazo'},
        {label:'Testes expirados',value:summary.expired,detail:'Exigem revisão administrativa'},
        {label:'Acordos manuais',value:summary.manual,detail:'Sem confirmação de pagamento'}]).map((metric,index)=>
        <article key={metric.label} className={`platform-contracts-metric${index===2&&metric.value?' is-attention':''}`}>
          <small>{metric.label}</small><strong>{metric.value.toLocaleString('pt-BR')}</strong><span>{metric.detail}</span>
        </article>)}
    </div>}
    {draft&&<section className="platform-plans-editor" aria-labelledby="contract-edit-title">
      <div className="platform-plans-editor-heading"><div><p className="platform-eyebrow">REGISTRO COMERCIAL</p>
        <h2 id="contract-edit-title">{draft.expectedVersion?'Atualizar contrato':'Vincular empresa a um plano'}</h2>
        <p>O preço e o período serão congelados na atribuição. Não é uma cobrança.</p></div>
        <Button type="button" className="platform-plans-close" aria-label="Fechar formulário" onClick={close} variant="ghost">×</Button></div>
      <form className="platform-plans-form" onSubmit={event=>void submit(event)}>
        {draft.expectedVersion===0?<div className="platform-contracts-company-search platform-plans-wide">
          <Label>Buscar empresa existente
            <Input value={companySearch} maxLength={100} onChange={event=>setCompanySearch(event.target.value)}
              placeholder="Nome da empresa…" disabled={saving}/></Label>
          <Label>Empresa
            <NativeSelect required value={draft.tenantId&&draft.companyId?`${draft.tenantId}:${draft.companyId}`:''}
              onChange={event=>{
                const selected=choices.find(option=>`${option.tenantId}:${option.id}`===event.target.value);
                setDraft({...draft,tenantId:selected?.tenantId??'',companyId:selected?.id??''});
                setCompanyName(selected?.name??'');
              }} disabled={saving||searchingCompanies}>
              <option value="">{searchingCompanies?'Consultando empresas…':'Selecione uma empresa'}</option>
              {choices.map(company=><option key={company.tenantId+company.id} value={`${company.tenantId}:${company.id}`}>{company.name}</option>)}
            </NativeSelect>
          </Label>
          <small>Busca limitada aos primeiros 50 resultados. Refine o nome se necessário.</small>
        </div>:<div className="platform-contracts-company-static platform-plans-wide">
          <span>Empresa</span><strong>{companyName}</strong>
          <small>O identificador da empresa não pode ser trocado nesta edição.</small>
        </div>}
        <Label>Plano
          <NativeSelect required value={draft.planId} disabled={saving}
            onChange={event=>setDraft({...draft,planId:event.target.value})}>
            <option value="">Selecione o plano</option>
            {plans.filter(plan=>plan.state==='published'||plan.id===draft.planId).map(plan=>
              <option key={plan.id} value={plan.id}>{plan.name} · {money(plan.priceCents)}/{plan.billingPeriod==='monthly'?'mês':'ano'}{plan.state!=='published'?' (indisponível)':''}</option>)}
          </NativeSelect>
        </Label>
        <Label>Situação comercial
          <NativeSelect value={draft.status} disabled={saving}
            onChange={event=>setDraft({...draft,status:event.target.value as ContractStatus,
              trialDays:event.target.value==='trial'?14:null})}>
            <option value="proposed">Proposta registrada</option><option value="trial">Teste cadastrado</option>
            <option value="manual">Acordo manual, sem cobrança</option>
            {draft.expectedVersion>0&&<option value="cancelled">Cancelar vínculo</option>}
          </NativeSelect>
        </Label>
        {draft.status==='trial'&&<Label>Dias de teste (1–90)
          <Input type="number" min={1} max={90} required value={trialDays}
            onChange={event=>setTrialDays(event.target.value)} disabled={saving}/>
        </Label>}
        <div className="platform-plans-wide">
          {formError&&<p className="platform-ops-error" role="alert">{formError}</p>}
          <p className="platform-plans-disclaimer">Esta ação salva uma relação comercial interna. Não emite boleto, não cobra Pix,
            não libera módulos automaticamente e não comprova pagamento.</p>
          <div className="platform-plans-form-actions">
            <Button type="button" className="company-secondary-button" onClick={close} disabled={saving} variant="ghost">Cancelar</Button>
            <Button type="submit" className="company-primary-button" disabled={saving} variant="ghost">{saving?'Registrando…':'Confirmar registro'}</Button>
          </div>
        </div>
      </form>
    </section>}
    <section className="platform-plans-board">
      <div className="platform-plans-board-heading">
        <div><p className="platform-eyebrow">ACORDOS REGISTRADOS</p><h2>Empresas e planos</h2></div>
        <div className="platform-plans-filters">
          <Label className="platform-plans-search"><Icon name="search"/>
            <span className="sr-only">Buscar contratos</span>
            <Input value={search} maxLength={100} onChange={event=>setSearch(event.target.value)}
              placeholder="Buscar contrato…"/></Label>
          <NativeSelect aria-label="Filtrar contratos" value={filter} onChange={event=>setFilter(event.target.value as Filter)}>
            <option value="all">Todos</option><option value="attention">Exigem atenção</option>
            <option value="trial">Em teste</option><option value="manual">Manuais</option>
            <option value="proposed">Propostas</option>
          </NativeSelect>
        </div>
      </div>
      {!snapshot&&!error?<div className="platform-ops-empty" role="status">Carregando vínculos comerciais…</div>
        :visible.length?<div className="platform-contracts-grid">{visible.map(contract=>
          <article className="platform-contract-card" key={contract.tenantId+contract.companyId}>
            <div className="platform-contract-card-top"><span className="platform-contract-icon"><Icon name="building"/></span>
              <span className={`platform-contract-status is-${contract.effectiveStatus}`}>{names[contract.effectiveStatus]}</span></div>
            <h3>{contract.companyName}</h3><p>{contract.planName}</p>
            <div className="platform-contract-price"><strong>{money(contract.priceCents)}</strong>
              <span>/{contract.billingPeriod==='monthly'?'mês':'ano'} · preço registrado</span></div>
            {contract.trialEndsAt&&<p className="platform-contract-expiry">Fim do teste: {date(contract.trialEndsAt)}</p>}
            <footer className="platform-contract-footer">
              <small>Versão {contract.version} · {date(contract.updatedAt)}</small>
              {canManage&&<Button className="company-secondary-button" type="button" onClick={()=>edit(contract)} variant="ghost">
                <Icon name="settings"/>Editar</Button>}
            </footer>
          </article>)}</div>:<div className="platform-ops-empty"><span className="platform-ops-empty-icon"><Icon name="briefcase"/></span>
          <strong>{snapshot?.contracts.length?'Nenhum vínculo neste filtro':'Nenhum contrato cadastrado'}</strong>
          <p>Os acordos aparecerão aqui quando associados a empresas existentes.</p>
        </div>}
      {snapshot&&<footer className="platform-plans-footnote">
        Mostrando {visible.length} de até {Math.min(snapshot.summary.total,100)} contratos recentes.
        {snapshot.summary.total>100?' Refine a gestão ou implemente paginação para o restante.':''}
      </footer>}
    </section>
    {snapshot&&<section className="platform-plans-events">
      <div className="platform-plans-board-heading"><div><p className="platform-eyebrow">HISTÓRICO AUDITADO</p>
        <h2>Movimentações de contratos</h2></div></div>
      {snapshot.events.length?<ol>{snapshot.events.map(event=><li key={event.id}>
        <span className="platform-plan-event-symbol"><Icon name="activity"/></span>
        <div><strong>{event.action==='assigned'?'Acordo registrado':'Acordo atualizado'} · {event.companyName}</strong>
          <small>{names[event.toStatus]} · Versão {event.version} · {date(event.changedAt)}</small></div>
      </li>)}</ol>:<div className="platform-ops-empty">Nenhuma movimentação registrada.</div>}
    </section>}
  </>;
}
