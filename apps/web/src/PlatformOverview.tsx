import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
type Ecosystem = { id: string; name: string; description: string; segments: {name: string}[] };

const indicators = [
  { label: 'Empresas cadastradas', detail: 'Base de clientes' },
  { label: 'Preparações em curso', detail: 'Fila, processamento e reagendamento' },
  { label: 'Precisam de atenção', detail: 'Falhas ou requisitos pendentes' },
  { label: 'Preparações concluídas', detail: 'Jobs finalizados' },
];

function Arrow() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>;
}

function EmptyIcon({type}: {type: 'chart' | 'company' | 'attention'}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    {type === 'chart' ? <><path d="M4 4v16h16M8 16v-4M12 16V8M16 16v-3"/></> : type === 'company' ? <><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h2m4 0h2M8 12h2m4 0h2m-6 9v-5h4v5"/></> : <><path d="M12 3 3.5 19h17L12 3Z"/><path d="M12 9v4m0 3h.01"/></>}
  </svg>;
}

export default function PlatformOverview({catalog, catalogAllowed, catalogError, reloadCatalog, securityAllowed, companiesAllowed, onAccessChange, companyCreateAllowed, onCreate, refreshKey}: {
  catalog: Ecosystem[] | null;
  catalogAllowed: boolean;
  catalogError: boolean;
  reloadCatalog: () => void;
  securityAllowed: boolean;
  companiesAllowed: boolean;
  onAccessChange: () => void;
  companyCreateAllowed: boolean;
  onCreate: () => void;
  refreshKey: number;
}) {
  const [companyData, setCompanyData] = useState<{page: CompanyPage; total: string} | null>(null);
  const [operations, setOperations] = useState<PlatformOperationsSnapshot | null>(null);
  const [operationsError, setOperationsError] = useState(false);
  const [companyError, setCompanyError] = useState(false);
  const [companyLoading, setCompanyLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const accessChange = useRef(onAccessChange);
  accessChange.current = onAccessChange;
  useEffect(() => {
    const controller = new AbortController();
    setCompanyData(null); setCompanyError(false);
    if (!companiesAllowed) { setCompanyLoading(false); return () => controller.abort(); }
    setCompanyLoading(true);
    void (async () => {
      try {
        const [pageResponse, metricResponse] = await Promise.all([
          fetch('/api/platform/companies?limit=5', { credentials: 'include', signal: controller.signal }),
          fetch('/api/platform/company-metrics', { credentials: 'include', signal: controller.signal }),
        ]);
        if (controller.signal.aborted) return;
        if ([pageResponse.status, metricResponse.status].some(status => [401, 403, 428].includes(status))) { setCompanyError(true); accessChange.current(); return; }
        if (!pageResponse.ok || !metricResponse.ok) throw new Error('Consulta indisponível');
        const page: CompanyPage = await pageResponse.json();
        const metric: {totalCompanies: string} = await metricResponse.json();
        if (!/^\d+$/.test(metric.totalCompanies)) throw new Error('Indicador inválido');
        if (!controller.signal.aborted) setCompanyData({ page, total: metric.totalCompanies });
      } catch (cause) {
        if (!(cause instanceof DOMException && cause.name === 'AbortError')) setCompanyError(true);
      } finally { if (!controller.signal.aborted) setCompanyLoading(false); }
    })();
    return () => controller.abort();
  }, [companiesAllowed, revision, refreshKey]);
  useEffect(()=>{
    if(!companiesAllowed){setOperations(null);setOperationsError(false);return;}
    const controller=new AbortController();
    let inFlight=false;
    const refresh=async()=>{
      if(inFlight || controller.signal.aborted || document.visibilityState!=='visible' || !navigator.onLine)return;
      inFlight=true;
      try{
        const data=await getPlatformOperations(fetch,controller.signal,50);
        if(!controller.signal.aborted){setOperations(data);setOperationsError(false);}
      }catch(cause){
        if(controller.signal.aborted)return;
        if(cause instanceof PlatformOperationsError&&[401,403,428].includes(cause.status)){
          setOperations(null);accessChange.current();return;
        }
        // Keep the last verified snapshot visible but mark it as stale.
        setOperationsError(true);
      }finally{inFlight=false;}
    };
    void refresh();
    const resume=()=>{void refresh();};
    const timer=window.setInterval(resume,45000);
    window.addEventListener('focus',resume);
    window.addEventListener('online',resume);
    document.addEventListener('visibilitychange',resume);
    return ()=>{
      controller.abort();window.clearInterval(timer);
      window.removeEventListener('focus',resume);
      window.removeEventListener('online',resume);
      document.removeEventListener('visibilitychange',resume);
    };
  },[companiesAllowed,revision,refreshKey]);
  const liveValues=[
    companyData ? Number(companyData.total) : null,
    operations ? operations.summary.queued+operations.summary.running+operations.summary.retryWait : null,
    operations ? operations.summary.failed+operations.summary.blocked : null,
    operations ? operations.summary.completed : null,
  ];
  const attentionJobs=(operations?.jobs??[]).filter(job=>job.state==='failed'||job.state==='blocked').slice(0,4);
  return <>
    <header className="overview-header">
      <div><p className="overview-kicker">ÁREA DA PLATAFORMA</p><h1>Dashboard</h1><p>Visão geral da sua plataforma.</p></div>
      <div className="overview-header-actions"><div className="overview-session"><span aria-hidden="true"/> Sessão protegida</div>{companyCreateAllowed && <Button className="company-primary-button company-create-launch" type="button" onClick={onCreate} variant="default"><span aria-hidden="true">+</span> Criar empresa</Button>}</div>
    </header>

    <section className="overview-indicators" aria-label="Indicadores principais">
      {indicators.map((item, index)=><Card className="overview-indicator" key={item.label}>
        <div className="overview-indicator-top"><span>{item.label}</span><span className="overview-indicator-dot" aria-hidden="true"/></div>
        <strong>{liveValues[index]===null ? '—' : new Intl.NumberFormat('pt-BR').format(liveValues[index]??0)}</strong><p>{item.detail}</p>
        <small>{!companiesAllowed?'Seu perfil não tem acesso':index===0?(companyLoading?'Carregando dados…':companyError?'Dados indisponíveis':'Atualizado pelo diretório'):operationsError?'Atualização temporariamente indisponível':operations?'Dados reais do provisionamento':'Carregando operações…'}</small>
      </Card>)}
    </section>

    <div className="overview-primary-grid">
      <section className="overview-panel overview-finance" aria-labelledby="overview-finance-title">
        <div className="overview-panel-heading"><div><span className="overview-section-label">FINANCEIRO</span><h2 id="overview-finance-title">Receita ao longo do tempo</h2><p>Acompanhe a evolução financeira da plataforma.</p></div><Badge className="overview-state" variant="outline">Aguardando dados</Badge></div>
        <div className="overview-finance-empty"><div className="overview-empty-icon"><EmptyIcon type="chart"/></div><strong>Seu gráfico aparecerá aqui</strong><p>As informações financeiras serão exibidas quando a fonte de dados estiver conectada.</p></div>
      </section>

      <section className="overview-panel overview-products" aria-labelledby="overview-products-title">
        <div className="overview-panel-heading"><div><span className="overview-section-label">PRODUTOS</span><h2 id="overview-products-title">Ecossistemas</h2><p>As soluções que fazem parte do Planora.</p></div></div>
        {!catalogAllowed ? <div className="overview-inline-empty">Seu perfil não tem acesso ao catálogo.</div> : catalogError ? <div className="overview-inline-empty" role="alert">Não foi possível carregar o catálogo. <Button type="button" onClick={reloadCatalog} variant="ghost">Tentar novamente</Button></div> : catalog === null ? <div className="overview-inline-empty" role="status">Carregando produtos…</div> : catalog.length === 0 ? <div className="overview-inline-empty">Nenhum produto cadastrado.</div> : <div className="overview-product-list">{catalog.map(item=><a href={`/app/ecossistemas?ecossistema=${encodeURIComponent(item.id)}`} key={item.id}><span className={`overview-product-icon symbol-${item.id}`}>{item.name.split(' ').at(-1)?.slice(0, 1)}</span><span><strong>{item.name}</strong><small>{item.description}</small></span><Arrow/></a>)}</div>}
      </section>
    </div>

    <div className="overview-secondary-grid">
      <section className="overview-panel overview-recent" aria-labelledby="overview-recent-title">
        <div className="overview-panel-heading"><div><span className="overview-section-label">CLIENTES</span><h2 id="overview-recent-title">Empresas recentes</h2><p>As empresas adicionadas à sua plataforma.</p></div>{companiesAllowed && <a className="overview-state overview-directory-link" href="/app/empresas">Ver diretório</a>}</div>
        {!companiesAllowed ? <div className="overview-small-empty"><div className="overview-empty-icon"><EmptyIcon type="company"/></div><div><strong>Consulta restrita</strong><p>Seu perfil não tem acesso ao diretório de empresas.</p></div></div> : companyLoading ? <div className="overview-inline-empty" role="status">Carregando empresas…</div> : companyError ? <div className="overview-inline-empty" role="alert">Não foi possível carregar as empresas. <Button type="button" onClick={() => setRevision(value => value + 1)} variant="ghost">Tentar novamente</Button></div> : !companyData?.page.companies.length ? <div className="overview-small-empty"><div className="overview-empty-icon"><EmptyIcon type="company"/></div><div><strong>Nenhuma empresa cadastrada</strong><p>As empresas cadastradas aparecerão aqui.</p></div></div> : <div className="overview-company-list">{companyData.page.companies.map(company => <div className="overview-company-row" key={`${company.tenantId}:${company.id}`}><strong>{company.name}</strong><span>{tenantStatus(company.tenantStatus)}</span><span>{companyDate(company.createdAt)}</span></div>)}</div>}
      </section>

      <section className="overview-panel overview-attention" aria-labelledby="overview-attention-title">
        <div className="overview-panel-heading"><div><span className="overview-section-label">ACOMPANHAMENTO</span><h2 id="overview-attention-title">Central de atenção</h2><p>O que precisa da sua equipe.</p></div></div>
        {!companiesAllowed ? <div className="overview-small-empty"><div className="overview-empty-icon"><EmptyIcon type="attention"/></div><div><strong>Acesso restrito</strong><p>Seu perfil não possui acesso aos eventos operacionais.</p></div></div>
          : operationsError&&!operations ? <div className="overview-small-empty" role="alert"><div className="overview-empty-icon"><EmptyIcon type="attention"/></div><div><strong>Monitoramento indisponível</strong><p>Não foi possível consultar a fila.</p><Button type="button" onClick={()=>setRevision(value=>value+1)} variant="ghost">Recarregar</Button></div></div>
          : !operations ? <div className="overview-inline-empty" role="status">Consultando preparação das empresas…</div>
          : attentionJobs.length ? <div className="overview-ops-attention">{attentionJobs.map(job=><a key={job.tenantId+job.companyId} href="/app/operacoes" className="overview-ops-attention-row">
              <span className={`overview-ops-alert is-${job.state}`} aria-hidden="true">!</span>
              <span><strong>{job.companyName}</strong><small>{job.state==='failed'?'Falha na preparação':'Aguardando requisitos'}</small></span><Arrow/></a>)}</div>
          : <div className="overview-small-empty"><div className="overview-empty-icon"><EmptyIcon type="attention"/></div><div><strong>Nenhuma falha ou bloqueio na amostra</strong><p>As situações que exigem acompanhamento aparecem automaticamente aqui.</p></div></div>}
        {companiesAllowed&&<a className="overview-text-link" href="/app/operacoes">Abrir centro de operações <Arrow/></a>}
        {securityAllowed&&<a className="overview-text-link" href="/app/seguranca">Consultar segurança <Arrow/></a>}
      </section>
    </div>
  </>;
}
import { useEffect, useRef, useState } from 'react';
import { companyDate, tenantStatus, type CompanyPage } from './platform-company-data';
import {getPlatformOperations,PlatformOperationsError,type PlatformOperationsSnapshot} from './platform-operations.mjs';

