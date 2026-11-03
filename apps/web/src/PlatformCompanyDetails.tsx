import { useEffect, useRef, useState } from 'react';
import PlatformCompanyCreate, {companyDraftKey, type CompanyDraftStore} from './PlatformCompanyCreate';
import { companyDate, tenantStatus, type CompanyDetails } from './platform-company-data';

type Catalog = {id:string;name:string;segments:{name:string}[]};
export default function PlatformCompanyDetails({viewerId, draftStore, tenantId, companyId, canEdit, catalog, catalogAllowed, catalogError, reloadCatalog, onAccessChange}: {
  viewerId:string; draftStore:CompanyDraftStore; tenantId:string; companyId:string; canEdit:boolean; catalog:Catalog[] | null; catalogAllowed:boolean; catalogError:boolean; reloadCatalog:()=>void; onAccessChange:()=>void;
}) {
  const [company,setCompany] = useState<CompanyDetails | null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [revision,setRevision] = useState(0);
  const [editing,setEditing] = useState(false);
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
  if (loading) return <div className="platform-empty-state" role="status">Carregando empresa…</div>;
  if (error || !company) return <div className="platform-empty-state" role="alert">{error || 'Empresa não encontrada.'} <button type="button" onClick={()=>setRevision(value=>value+1)}>Tentar novamente</button> <a href="/app/empresas">Voltar ao diretório</a></div>;
  if ((editing || draftStore.has(companyDraftKey(company))) && canEdit) return <PlatformCompanyCreate viewerId={viewerId} draftStore={draftStore} editing={company} directoryAllowed catalog={catalog} catalogAllowed={catalogAllowed} catalogError={catalogError} reloadCatalog={reloadCatalog} onAccessChange={onAccessChange}/>;
  const product=catalog?.find(item=>item.id===company.ecosystemId)?.name;
  const value=(label:string,content:string | null | undefined) => <div><dt>{label}</dt><dd>{content || 'Não informado'}</dd></div>;
  return <>
    <a className="platform-back" href="/app/empresas">← Voltar para empresas</a>
    <div className="platform-intro"><div><p className="platform-eyebrow">CADASTRO DA EMPRESA</p><h1>{company.name}</h1><p>Dados e situação do espaço cadastrado.</p></div>{canEdit && <button type="button" className="company-primary-button" onClick={()=>setEditing(true)}>Editar dados</button>}</div>
    <section className="company-details-panel" aria-labelledby="company-details-title"><div className="company-details-heading"><div><h2 id="company-details-title">Informações da empresa</h2><p>Cadastrada em {companyDate(company.createdAt)}</p></div><span className={`company-status ${company.tenantStatus==='active' ? 'is-active' : ''}`}>{tenantStatus(company.tenantStatus)}</span></div>
      {!company.profileAvailable && <div className="company-form-notice">Este cadastro antigo ainda não possui dados complementares. {canEdit && 'Use a edição para adicioná-los.'}</div>}
      <dl className="company-review company-details-list">{value('Nome fantasia',company.name)}{value('Razão social',company.legalName)}{value('CPF ou CNPJ',company.document)}{value('E-mail corporativo',company.email)}{value('Telefone',company.phone)}{value('WhatsApp',company.whatsapp)}{value('Site',company.website)}{value('Inscrição estadual',company.stateRegistration)}{value('Inscrição municipal',company.municipalRegistration)}{value('Endereço',company.address)}{value('Cidade',company.city)}{value('Estado',company.state)}{value('CEP',company.postalCode)}{value('País',company.country)}{value('Fuso horário',company.timezone)}{value('Moeda',company.currency)}{value('Idioma',company.locale)}{value('Produto',product ?? (company.ecosystemId ? 'Produto associado' : null))}{value('Segmento',company.segmentName)}</dl>
    </section>
    <p className="platform-caption">O estado do espaço é apresentado separadamente de planos, assinaturas e provisionamento.</p>
  </>;
}
