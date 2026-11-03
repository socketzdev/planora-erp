import { useEffect, useRef, useState } from 'react';
import PlatformCompanyCreate, {companyDraftKey, type CompanyDraftStore} from './PlatformCompanyCreate';
import { companyDate, tenantStatus, type CompanyDetails } from './platform-company-data';
import { finishProvisionRetry, prepareProvisionRetry } from './provision-retry.mjs';

type Catalog = {id:string;name:string;segments:{name:string}[]};
export default function PlatformCompanyDetails({viewerId, draftStore, tenantId, companyId, canEdit, catalog, catalogAllowed, catalogError, reloadCatalog, onAccessChange}: {
  viewerId:string; draftStore:CompanyDraftStore; tenantId:string; companyId:string; canEdit:boolean; catalog:Catalog[] | null; catalogAllowed:boolean; catalogError:boolean; reloadCatalog:()=>void; onAccessChange:()=>void;
}) {
  const [company,setCompany] = useState<CompanyDetails | null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [revision,setRevision] = useState(0);
  const [editing,setEditing] = useState(false);
  const [retrying,setRetrying] = useState(false);
  const [retryError,setRetryError] = useState('');
  const [retryMessage,setRetryMessage] = useState('');
  const [duplicateRetry,setDuplicateRetry] = useState(false);
  const retryInFlight=useRef<AbortController | null>(null);
  useEffect(()=>{setRetrying(false);setRetryError('');setRetryMessage('');setDuplicateRetry(false);return ()=>{retryInFlight.current?.abort();retryInFlight.current=null;};},[viewerId,tenantId,companyId]);
  const accessChange=useRef(onAccessChange); accessChange.current=onAccessChange;
  useEffect(() => {
    const controller=new AbortController(); setLoading(true); setCompany(null); setError('');
    void (async () => {
      try {
        const response=await fetch(`/api/platform/companies/${encodeURIComponent(tenantId)}/${encodeURIComponent(companyId)}`,{credentials:'include',signal:controller.signal});
        if (controller.signal.aborted) return;
        if ([401,403,428].includes(response.status)) { setError('Seu acesso mudou. Verificando novamente…'); accessChange.current(); return; }
        if (response.status===404) { setError('Empresa não encontrada.'); return; }
        if (!response.ok) throw new Error('indisponível');
        const data:{company:CompanyDetails}=await response.json(); if (!controller.signal.aborted) setCompany(data.company);
      } catch (cause) { if (!(cause instanceof DOMException && cause.name==='AbortError')) setError('Não foi possível carregar os detalhes da empresa.'); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  },[tenantId,companyId,revision]);
  async function retryProvision(startNew=false) {
    if (retryInFlight.current) return;
    const controller=new AbortController(); retryInFlight.current=controller;
    setRetrying(true); setRetryError(''); setRetryMessage(''); setDuplicateRetry(false);
    try {
      const storageKey=`planora.company.provision.${tenantId}.${companyId}:actor:${encodeURIComponent(viewerId)}`;
      const attempt=await prepareProvisionRetry(sessionStorage,localStorage,storageKey,viewerId,navigator.locks,startNew);
      if (controller.signal.aborted) return;
      if (attempt.kind==='completed') {setDuplicateRetry(true);setRetryMessage('Uma solicitação anterior já foi confirmada. Confira o andamento antes de iniciar outra.');return;}
      if (attempt.kind==='pending') {setRetryError('Há uma solicitação anterior sem confirmação. Use “Tentar novamente” para recuperar o resultado antes de iniciar outra.');return;}
      if (attempt.kind!=='ready') throw new Error('referência indisponível');
      const requestKey=attempt.key;
      const response=await fetch(`/api/platform/companies/${encodeURIComponent(tenantId)}/${encodeURIComponent(companyId)}/provision-retry`,{
        method:'POST',credentials:'include',headers:{'content-type':'application/json','x-planora-actor':viewerId,'idempotency-key':requestKey},body:'{}',signal:controller.signal,
      });
      if (controller.signal.aborted) return;
      if ([401,403,428].includes(response.status)) { setRetryError('Seu acesso mudou. Verificando novamente…'); onAccessChange(); return; }
      if (response.status===409) {await finishProvisionRetry(sessionStorage,localStorage,storageKey,viewerId,navigator.locks,requestKey,'conflict');if (!controller.signal.aborted) setRetryError('A situação mudou. Atualize o andamento; sua solicitação permanece registrada neste navegador.');return;}
      if (!response.ok || (await response.json() as {result?:string}).result!=='accepted') throw new Error('indisponível');
      if (controller.signal.aborted) return;
      if (!await finishProvisionRetry(sessionStorage,localStorage,storageKey,viewerId,navigator.locks,requestKey,'accepted')) throw new Error('armazenamento indisponível');
      if (controller.signal.aborted) return;
      setRetryMessage('Solicitação confirmada, inclusive se já havia sido enviada antes. Confira o andamento; se continuar com falha, revise os dados e solicite outra tentativa.');
      setRevision(value=>value+1);
    } catch { if (!controller.signal.aborted) setRetryError('Não foi possível solicitar uma nova tentativa. Confira o andamento e tente novamente.'); }
    finally {if (!controller.signal.aborted) setRetrying(false);if (retryInFlight.current===controller) retryInFlight.current=null;}
  }
  if (loading) return <div className="platform-empty-state" role="status">Carregando empresa…</div>;
  if (error || !company) return <div className="platform-empty-state" role="alert">{error || 'Empresa não encontrada.'} <button type="button" onClick={()=>setRevision(value=>value+1)}>Tentar novamente</button> <a href="/app/empresas">Voltar ao diretório</a></div>;
  if ((editing || draftStore.has(companyDraftKey(company))) && canEdit) return <PlatformCompanyCreate viewerId={viewerId} draftStore={draftStore} editing={company} directoryAllowed catalog={catalog} catalogAllowed={catalogAllowed} catalogError={catalogError} reloadCatalog={reloadCatalog} onAccessChange={onAccessChange}/>;
  const product=catalog?.find(item=>item.id===company.ecosystemId)?.name;
  const value=(label:string,content:string | null | undefined) => <div><dt>{label}</dt><dd>{content || 'Não informado'}</dd></div>;
  const provisioning=company.provisioning;
  const provisioningStatus:Record<string,string>={queued:'Na fila',running:'Em andamento',retry_wait:'Aguardando nova tentativa',blocked:'Aguardando informações',failed:'Falha na preparação',completed:'Concluído'};
  const stepLabels:Record<string,string>={validate:'Conferir estrutura inicial',owner:'Definir responsável',plan:'Vincular plano',activate:'Ativar ambiente'};
  const stepStatus:Record<string,string>={waiting:'Aguardando',completed:'Concluída',failed:'Falhou'};
  return <>
    <a className="platform-back" href="/app/empresas">← Voltar para empresas</a>
    <div className="platform-intro"><div><p className="platform-eyebrow">CADASTRO DA EMPRESA</p><h1>{company.name}</h1><p>Dados e situação do espaço cadastrado.</p></div>{canEdit && <button type="button" className="company-primary-button" onClick={()=>setEditing(true)}>Editar dados</button>}</div>
    <section className="company-details-panel" aria-labelledby="company-details-title"><div className="company-details-heading"><div><h2 id="company-details-title">Informações da empresa</h2><p>Cadastrada em {companyDate(company.createdAt)}</p></div><span className={`company-status ${company.tenantStatus==='active' ? 'is-active' : ''}`}>{tenantStatus(company.tenantStatus)}</span></div>
      {!company.profileAvailable && <div className="company-form-notice">Este cadastro antigo ainda não possui dados complementares. {canEdit && 'Use a edição para adicioná-los.'}</div>}
      <dl className="company-review company-details-list">{value('Nome fantasia',company.name)}{value('Razão social',company.legalName)}{value('CPF ou CNPJ',company.document)}{value('E-mail corporativo',company.email)}{value('Telefone',company.phone)}{value('WhatsApp',company.whatsapp)}{value('Site',company.website)}{value('Inscrição estadual',company.stateRegistration)}{value('Inscrição municipal',company.municipalRegistration)}{value('Endereço',company.address)}{value('Cidade',company.city)}{value('Estado',company.state)}{value('CEP',company.postalCode)}{value('País',company.country)}{value('Fuso horário',company.timezone)}{value('Moeda',company.currency)}{value('Idioma',company.locale)}{value('Produto',product ?? (company.ecosystemId ? 'Produto associado' : null))}{value('Segmento',company.segmentName)}</dl>
    </section>
    <section className="company-details-panel company-provision-panel" aria-labelledby="provision-title">
      <div className="company-details-heading"><div><h2 id="provision-title">Preparação do ambiente</h2><p>Acompanhe as etapas registradas para esta empresa.</p></div>{provisioning && <span className="company-status">{provisioningStatus[provisioning.state] ?? 'Situação desconhecida'}</span>}</div>
      {provisioning ? <><ol className="company-provision-steps">{provisioning.steps.map((step,index)=><li key={step.step}><span className={step.state==='completed' ? 'is-complete' : ''} aria-hidden="true">{step.state==='completed' ? '✓' : index+1}</span><strong>{stepLabels[step.step] ?? step.step}</strong><small>{stepStatus[step.state] ?? 'Situação desconhecida'}</small></li>)}</ol>
        {provisioning.blockedReason==='OWNER_AND_PLAN_REQUIRED' && <div className="company-form-notice">A estrutura inicial foi conferida. O ambiente ainda aguarda a definição do responsável e do plano comercial.</div>}
        <div className="company-provision-actions"><button className="company-secondary-button" type="button" onClick={()=>setRevision(value=>value+1)}>Atualizar andamento</button>{provisioning.state==='failed' && company.tenantStatus==='pending' && canEdit && <button className="company-primary-button" type="button" disabled={retrying} onClick={()=>void retryProvision()}>{retrying ? 'Solicitando…' : 'Tentar novamente'}</button>}</div>{provisioning.state==='failed' && company.tenantStatus!=='pending' && <p className="platform-caption">Uma nova tentativa só está disponível enquanto o cadastro estiver pendente.</p>}{retryMessage && <p className="company-form-notice" role="status">{retryMessage}</p>}{duplicateRetry && provisioning.state==='failed' && company.tenantStatus==='pending' && canEdit && <button className="company-secondary-button" type="button" disabled={retrying} onClick={()=>void retryProvision(true)}>Solicitar outra tentativa</button>}{retryError && <p className="company-form-error" role="alert">{retryError}</p>}</> : <div className="company-form-notice">Ainda não há uma preparação registrada para esta empresa.</div>}
    </section>
    <p className="platform-caption">O estado do espaço é apresentado separadamente de planos, assinaturas e provisionamento.</p>
  </>;
}
