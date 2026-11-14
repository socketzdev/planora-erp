import { Fragment, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Asterisk, CaretDown, ChartBar, ChartLineUp, ForkKnife, GearSix, House, List, MagnifyingGlass, Motorcycle, Package, Receipt, ShoppingCart, Desk as Table, UsersThree, Sparkle, CalendarCheck, X } from '@phosphor-icons/react';
import { UnavailablePage } from './FoodUnavailablePage';
const CardapioPage = lazy(() => import('./FoodCardapioPage').then(module => ({ default: module.CardapioPage })));
const MesasPage = lazy(() => import('./FoodMesasPage').then(module => ({ default: module.MesasPage })));
const OverviewPage = lazy(() => import('./FoodOverviewPage').then(module => ({ default: module.OverviewPage })));
const SettingsPage = lazy(() => import('./FoodSettingsPage').then(module => ({ default: module.SettingsPage })));
const FinancePage = lazy(() => import('./FoodOperationsPages').then(module => ({ default: module.FinancePage })));
const OrdersPage = lazy(() => import('./FoodOperationsPages').then(module => ({ default: module.OrdersPage })));
const ReportsPage = lazy(() => import('./FoodOperationsPages').then(module => ({ default: module.ReportsPage })));
const ClientesPage = lazy(() => import('./FoodClientesPage').then(module => ({ default: module.ClientesPage })));
const EstoquePage = lazy(() => import('./FoodEstoquePage').then(module => ({ default: module.EstoquePage })));
const FoodPosPage = lazy(() => import('./FoodPosPage').then(module => ({ default: module.FoodPosPage })));
const FoodDeliveryPage = lazy(() => import('./FoodDeliveryPage').then(module => ({ default: module.FoodDeliveryPage })));
const FoodReservationsPage = lazy(() => import('./FoodReservationsPage').then(module => ({ default: module.FoodReservationsPage })));
const FoodAIPage = lazy(() => import('./FoodAIPage').then(module => ({ default: module.FoodAIPage })));
import { FoodAccessError, getFoodCompanies, type FoodCompany } from './food-company-access.mjs';
import { FoodWordmark } from './FoodWordmark';
import { foodSectionFromSearch, foodSectionHref } from './food-navigation.mjs';
const FoodStaffPage = lazy(() => import('./FoodStaffPage').then(module => ({ default: module.FoodStaffPage })));
import {authorizedWorkspaceMode,getFoodWorkspaceRole} from './food-workspace-role.mjs';
import './food-dashboard.css';

export type FoodSection = 'overview' | 'tables' | 'orders' | 'pos' | 'menu' | 'kitchen' | 'delivery' | 'reservations' | 'customers' | 'staff' | 'stock' | 'finance' | 'reports' | 'settings' | 'ai';

type NavItem = { key: FoodSection; label: string; path: string; icon: ReactNode };
const navigation: NavItem[] = [
  { key: 'overview', label: 'Visão geral', path: 'visao-geral', icon: <House/> },
  { key: 'tables', label: 'Mesas', path: 'mesas', icon: <Table/> },
  { key: 'orders', label: 'Pedidos', path: 'pedidos', icon: <Receipt/> },
  { key: 'pos', label: 'PDV (Balcão)', path: 'pdv', icon: <ShoppingCart/> },
  { key: 'menu', label: 'Cardápio', path: 'cardapio', icon: <ForkKnife/> },
  { key: 'delivery', label: 'Entregas', path: 'entregas', icon: <Motorcycle/> },
  { key: 'reservations', label: 'Reservas', path: 'reservas', icon: <CalendarCheck/> },
  { key: 'customers', label: 'Clientes', path: 'clientes', icon: <UsersThree/> },
  { key: 'staff', label: 'Equipe de salão', path: 'equipe', icon: <UsersThree/> },
  { key: 'stock', label: 'Estoque', path: 'estoque', icon: <Package/> },
  { key: 'finance', label: 'Financeiro', path: 'financeiro', icon: <ChartLineUp/> },
  { key: 'reports', label: 'Relatórios', path: 'relatorios', icon: <ChartBar/> },
  { key: 'settings', label: 'Configurações', path: 'configuracoes', icon: <GearSix/> },
];

const navigationGroups: Partial<Record<FoodSection, string>> = {
  overview: 'ESPAÇO',
  tables: 'ATENDIMENTO',
  customers: 'GESTÃO',
  settings: 'PREFERÊNCIAS',
};

export function FoodWorkspace({ company, onChangeCompany }: { company: FoodCompany; onChangeCompany?: () => void }) {
  const [section, setSection] = useState<FoodSection>(() => foodSectionFromSearch(window.location.search, navigation, 'overview'));
  const [aiOpen,setAiOpen]=useState(()=>new URLSearchParams(window.location.search).get('secao')==='inteligencia');
  const [aiInitialized,setAiInitialized]=useState(()=>new URLSearchParams(window.location.search).get('secao')==='inteligencia');
  const aiTriggerRef=useRef<HTMLButtonElement>(null);
  const aiDialogRef=useRef<HTMLElement>(null);
  function openAgent(){setSidebar(false);setAiInitialized(true);setAiOpen(true);}
  function closeAgent(){
    setAiOpen(false);
    const url=new URL(window.location.href);
    if(url.searchParams.get('secao')==='inteligencia'){
      url.searchParams.delete('secao');
      window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
    }
  }
  useEffect(()=>{
    if(!aiOpen)return;
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const oldOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    const focusFrame=window.requestAnimationFrame(()=>aiDialogRef.current?.focus());
    const onKey=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();closeAgent();return;}
      if(event.key!=='Tab')return;
      const controls=Array.from(aiDialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]),textarea:not([disabled]),select:not([disabled]),input:not([disabled]),a[href],[tabindex="0"]')??[]).filter(node=>node.getClientRects().length>0);
      if(!controls.length){event.preventDefault();aiDialogRef.current?.focus();return;}
      const first=controls[0],last=controls[controls.length-1];
      if(event.shiftKey && (document.activeElement===first||document.activeElement===aiDialogRef.current)){event.preventDefault();last.focus();}
      else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first.focus();}
    };
    window.addEventListener('keydown',onKey);
    return()=>{window.cancelAnimationFrame(focusFrame);window.removeEventListener('keydown',onKey);document.body.style.overflow=oldOverflow;previous?.focus();};
  },[aiOpen]);
  useEffect(() => {
    const syncFromHistory = () => {
      const legacyAgent=new URLSearchParams(window.location.search).get('secao')==='inteligencia';
      setSection(foodSectionFromSearch(window.location.search,navigation,'overview'));
      setAiOpen(legacyAgent);
      if(legacyAgent)setAiInitialized(true);
    };
    window.addEventListener('popstate', syncFromHistory);
    return () => window.removeEventListener('popstate', syncFromHistory);
  }, []);
  const [mode,setMode]=useState<'loading'|'standard'|'waiter'|'error'>('loading');
  const [validatedScope,setValidatedScope]=useState('');
  const roleScope=`${company.tenantId}:${company.id}`;
  const [roleRevision,setRoleRevision]=useState(0);
  const roleCheckAt=useRef(0);
  useEffect(()=>{
    const controller=new AbortController();
    // O escopo novo é fail-closed; revalidações periódicas do MESMO escopo
    // não desmontam a página nem apagam formulários enquanto aguardam resposta.
    if(validatedScope!==roleScope){
      setMode('loading');
      setValidatedScope('');
    }
    getFoodWorkspaceRole(fetch,company,controller.signal)
      .then(role=>{if(!controller.signal.aborted){setMode(role);setValidatedScope(roleScope);}})
      .catch(()=>{if(!controller.signal.aborted){setMode('error');setValidatedScope(roleScope);}});
    return ()=>controller.abort();
  },[company.tenantId,company.id,roleRevision]);
  useEffect(()=>{
    // Papel de garçom pode ser alterado ou revogado enquanto o app está aberto.
    // Em cada revalidação, esconder ações administrativas até a resposta autenticada.
    roleCheckAt.current=Date.now();
    const recheck=()=>{
      if(document.visibilityState!=='visible'||!navigator.onLine)return;
      if(Date.now()-roleCheckAt.current<30000)return;
      roleCheckAt.current=Date.now();
      // Checagem em segundo plano. O servidor continua validando cada ação.
      setRoleRevision(value=>value+1);
    };
    const timer=window.setInterval(recheck,10000);
    window.addEventListener('focus',recheck);
    window.addEventListener('online',recheck);
    document.addEventListener('visibilitychange',recheck);
    return ()=>{
      window.clearInterval(timer);
      window.removeEventListener('focus',recheck);
      window.removeEventListener('online',recheck);
      document.removeEventListener('visibilitychange',recheck);
    };
  },[company.tenantId,company.id]);
  // Nunca exibir acesso de uma empresa diferente, mesmo enquanto uma requisição está pendente.
  const activeMode=authorizedWorkspaceMode(mode,validatedScope,roleScope);
  const waiterMode=activeMode==='waiter';
  const activeSection=waiterMode?'tables':section;
  const visibleNavigation=waiterMode?navigation.filter(item=>item.key==='tables'):navigation;
  const [sidebar, setSidebar] = useState(false); const [search, setSearch] = useState(''); const [message, setMessage] = useState('');
  const searchInput = useRef<HTMLInputElement>(null); const sidebarElement = useRef<HTMLElement>(null);
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !document.querySelector('[role="dialog"]')) { event.preventDefault(); searchInput.current?.focus(); }
      if (event.key === 'Escape') setSidebar(false);
    };
    window.addEventListener('keydown', handle); return () => window.removeEventListener('keydown', handle);
  }, []);
  useEffect(() => {
    if (!sidebar) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    sidebarElement.current?.querySelector<HTMLElement>('.fd-mobile-close')?.focus();
    const handle = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const controls = Array.from(sidebarElement.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]') ?? []).filter(item => item.getClientRects().length > 0);
      if (!controls.length) return;
      if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls[controls.length - 1].focus(); }
      else if (!event.shiftKey && document.activeElement === controls[controls.length - 1]) { event.preventDefault(); controls[0].focus(); }
    };
    window.addEventListener('keydown', handle);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', handle); previousFocus?.focus(); };
  }, [sidebar]);
  async function signOut() {
    try {
      const response = await fetch('/api/auth/sign-out', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (!response.ok) throw new Error('Falha ao sair');
      window.location.assign('/login');
    } catch { setMessage('Não foi possível sair. Tente novamente.'); }
  }
  function navigate(next: FoodSection) {
    if (next !== section) {
      const nextUrl = foodSectionHref(window.location.href, next, navigation);
      window.history.pushState(window.history.state, '', nextUrl);
    }
    setSection(next);
    setSidebar(false);
    setSearch('');
    setAiOpen(false);
    setMessage('');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  const nav = navigation.find(item => item.key === activeSection)!;
  const matching = search.trim() ? visibleNavigation.filter(item => item.label.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'))) : [];
  const companyName = company.name;
  if(activeMode==='loading')return <main className="fd-access"><section className="fd-access-card" role="status">
    <FoodWordmark/><h1>Preparando seu painel…</h1><p>Conferindo o perfil de acesso da sua empresa.</p>
  </section></main>;
  if(activeMode==='error')return <main className="fd-access"><section className="fd-access-card" role="alert">
    <FoodWordmark/><h1>Não foi possível confirmar seu acesso</h1><p>Atualize a página ou entre novamente. Nenhum painel será liberado sem essa verificação.</p>
    <div className="fd-access-actions"><button className="fd-primary" type="button" onClick={()=>{roleCheckAt.current=Date.now();setRoleRevision(value=>value+1);}}>Verificar novamente</button>
      <a className="fd-secondary" href="/login">Ir para login</a></div>
  </section></main>;
  return <div className={`fd-app${waiterMode?' fd-waiter-mode':''}`}>
    <a className="planora-skip-link" href="#food-content-main">Ir para o conteúdo principal</a>
    {sidebar && <button className="fd-mobile-backdrop" aria-label="Fechar menu" type="button" onClick={() => setSidebar(false)}/>}
    <aside ref={sidebarElement} id="fd-sidebar" className={`fd-sidebar${sidebar ? ' is-open' : ''}`}><div className="fd-brand"><span className="fd-brand-star" aria-hidden="true"><Asterisk size={27} weight="bold"/></span><FoodWordmark/><button className="fd-mobile-close" type="button" aria-label="Fechar menu" onClick={() => setSidebar(false)}><X size={19}/></button></div><nav aria-label="Menu do Planora Food">{visibleNavigation.map(item => <Fragment key={item.key}>{!waiterMode && navigationGroups[item.key] && <span className="fd-nav-section">{navigationGroups[item.key]}</span>}<button type="button" className={item.key === activeSection ? 'is-active' : ''} aria-current={item.key === activeSection ? 'page' : undefined} onClick={() => navigate(item.key)}>{item.icon}<span>{item.label}</span></button></Fragment>)}</nav><div className="fd-sidebar-bottom">{onChangeCompany && <button type="button" className="fd-signout" onClick={onChangeCompany}>Trocar empresa</button>}<a className="fd-signout" href="/configurar-celular">Segurança e celular</a><button type="button" className="fd-signout" onClick={() => void signOut()}>Sair da conta</button></div></aside>
    <div className="fd-main" inert={sidebar ? true : undefined}><header className="fd-topbar"><button className="fd-brand-toggle" type="button" aria-label="Abrir menu do Planora Food" aria-expanded={sidebar} aria-controls="fd-sidebar" onClick={() => setSidebar(true)}><span className="fd-brand-icon" aria-hidden="true"><Asterisk size={21} weight="bold"/></span><span className="fd-brand-name">Planora Food</span><CaretDown size={13} weight="bold" aria-hidden="true"/></button><div className="fd-top-location"><small>{waiterMode?'Área do garçom':'Workspace'}</small><strong>{waiterMode?'Atendimento':nav.label}</strong></div><form className="fd-global-search" onSubmit={event => { event.preventDefault(); if (matching[0]) navigate(matching[0].key); }}><MagnifyingGlass size={19}/><label className="fd-sr" htmlFor="fd-global-search">Buscar no sistema</label><input ref={searchInput} id="fd-global-search" placeholder="Buscar no sistema..." value={search} onChange={event => setSearch(event.target.value)}/><kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd>{search.trim() && <div className="fd-search-results">{matching.length ? matching.map(item => <button type="button" key={item.key} onClick={() => navigate(item.key)}>{item.icon}{item.label}</button>) : <p>Nenhuma seção encontrada.</p>}</div>}</form><div className="fd-top-right"><button ref={aiTriggerRef} type="button" className="fd-agent-trigger" onClick={openAgent} aria-label="Abrir Planora AI" title="Planora AI" aria-haspopup="dialog" aria-expanded={aiOpen} aria-controls="food-agent-dialog"><Sparkle size={21} weight="fill"/></button><div className="fd-company"><span>{companyName.charAt(0).toLocaleUpperCase('pt-BR')}</span><div><strong>{companyName}</strong><small>Empresa autorizada</small></div>{onChangeCompany && <button type="button" className="fd-company-change" onClick={onChangeCompany}>Trocar</button>}</div></div></header>
      <main id="food-content-main" tabIndex={-1} className="fd-content">{message && <div className="fd-notice" role="status">{message}<button type="button" aria-label="Fechar aviso" onClick={() => setMessage('')}><X size={16}/></button></div>}<Suspense fallback={<div className="fd-access-card" role="status">Carregando módulo da empresa…</div>}>{activeSection === 'overview' ? <OverviewPage company={company}/> : activeSection === 'tables' ? <MesasPage company={company}/> : activeSection === 'menu' ? <CardapioPage company={company}/> : activeSection === 'orders' ? <OrdersPage company={company}/> : activeSection === 'finance' ? <FinancePage company={company}/> : activeSection === 'reports' ? <ReportsPage company={company}/> : activeSection === 'customers' ? <ClientesPage company={company}/> : activeSection === 'staff' ? <FoodStaffPage company={company}/> : activeSection === 'stock' ? <EstoquePage company={company}/> : activeSection === 'pos' ? <FoodPosPage company={company}/> : activeSection === 'delivery' ? <FoodDeliveryPage company={company}/> : activeSection === 'reservations' ? <FoodReservationsPage company={company}/> : activeSection === 'settings' ? <SettingsPage company={company}/> : <UnavailablePage section={nav.label} companyName={companyName}/>}</Suspense><p className="fd-footer-note">{waiterMode?'Atendimento da unidade · Comandas exigem confirmação de impressão no dispositivo.':'Dados lidos do banco da sua empresa. Nenhuma cobrança externa é disparada.'}</p></main>
      <nav className="fd-bottom-nav" aria-label="Navegação rápida do Planora Food">
        {waiterMode ? <>
          <button type="button" className={activeSection==='tables'?'is-active':''} aria-current={activeSection==='tables'?'page':undefined} onClick={()=>navigate('tables')}>
            <Table size={22}/><span>Mesas</span>
          </button>
          <button type="button" className={aiOpen?'is-active':''} aria-expanded={aiOpen} aria-controls="food-agent-dialog" onClick={openAgent}>
            <Sparkle size={22}/><span>Planora AI</span>
          </button>
          <button type="button" aria-label="Abrir menu da conta" aria-controls="fd-sidebar" aria-expanded={sidebar} onClick={()=>setSidebar(true)}>
            <List size={22}/><span>Menu</span>
          </button>
        </> : <>
        {([
          ['overview','Início',<House size={21}/>],
          ['tables','Mesas',<Table size={21}/>],
          ['orders','Pedidos',<Receipt size={21}/>],
          ['pos','PDV',<ShoppingCart size={21}/>],
        ] as const).map(([key,label,icon]) => <button key={key} type="button" className={activeSection === key ? 'is-active' : ''} aria-current={activeSection === key ? 'page' : undefined} onClick={() => navigate(key)}>{icon}<span>{label}</span></button>)}
        <button type="button" aria-controls="fd-sidebar" aria-expanded={sidebar} onClick={() => setSidebar(true)} className={!['overview','tables','orders','pos'].includes(activeSection) ? 'is-active' : ''}><List size={21}/><span>Mais</span></button></>}
      </nav></div>
    {aiInitialized&&<div className={`fd-agent-layer${aiOpen?' is-open':''}`} aria-hidden={!aiOpen}>
      {aiOpen&&<button type="button" className="fd-agent-scrim" onClick={closeAgent} tabIndex={-1} aria-label="Fechar Planora AI"/>}
      <section id="food-agent-dialog" ref={aiDialogRef} className="fd-agent-dialog" role="dialog" aria-modal={aiOpen} aria-label="Planora AI" tabIndex={-1} inert={!aiOpen?true:undefined}>
        <header className="fd-agent-dialog-head"><span className="fd-agent-dialog-brand"><Sparkle size={19} weight="fill"/> Planora AI</span><button type="button" className="fd-agent-dialog-close" onClick={closeAgent} aria-label="Fechar Planora AI"><X size={19}/></button></header>
        <Suspense fallback={<div role="status" className="fd-agent-loading">Carregando o agente…</div>}><FoodAIPage company={company} compact/></Suspense>
      </section>
    </div>}
  </div>;
}

type Status = 'loading' | 'ready' | 'signed-out' | 'restricted' | 'mfa' | 'error';

export function FoodCompanyAccess() {
  const [status, setStatus] = useState<Status>('loading'); const [companies, setCompanies] = useState<FoodCompany[]>([]); const [selected, setSelected] = useState<FoodCompany | null>(null); const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    getFoodCompanies(fetch, controller.signal).then(items => { if (controller.signal.aborted) return; setCompanies(items); setSelected(current => current ? items.find(item => item.id === current.id && item.tenantId === current.tenantId) ?? null : items.length === 1 ? items[0] : null); setStatus('ready'); }).catch(error => { if (controller.signal.aborted) return; setSelected(null); setCompanies([]); setStatus(error instanceof FoodAccessError && error.status === 401 ? 'signed-out' : error instanceof FoodAccessError && error.status === 403 ? 'restricted' : error instanceof FoodAccessError && error.status === 428 ? 'mfa' : 'error'); });
    return () => controller.abort();
  }, [revision]);
  useEffect(() => { const check = () => { if (document.visibilityState === 'visible') setRevision(value => value + 1); }; window.addEventListener('focus', check); return () => window.removeEventListener('focus', check); }, []);
  if (status === 'ready' && selected) return <FoodWorkspace company={selected} onChangeCompany={companies.length > 1 ? () => setSelected(null) : undefined}/>;
  const title = status === 'loading' ? 'Carregando sua empresa…' : status === 'signed-out' ? 'Entre para continuar' : status === 'restricted' ? 'Acesso indisponível' : status === 'mfa' ? 'Confirme sua verificação' : status === 'error' ? 'Não foi possível carregar suas empresas' : companies.length ? 'Escolha sua empresa' : 'Sua empresa ainda não está disponível';
  return <main className="fd-access"><section className="fd-access-card"><div className="fd-brand"><FoodWordmark/></div><h1>{title}</h1><p>{status === 'loading' ? 'Verificando os acessos da sua conta.' : status === 'signed-out' ? 'Faça login para acessar a área da sua empresa.' : status === 'mfa' ? 'Conclua a verificação da conta antes de abrir a empresa.' : status === 'restricted' ? 'Sua conta não tem permissão para consultar esta área.' : status === 'error' ? 'Verifique a conexão e tente novamente.' : companies.length ? 'Você verá apenas empresas vinculadas à sua conta.' : 'O vínculo e o provisionamento precisam estar concluídos para liberar o acesso.'}</p>{status === 'signed-out' && <a className="fd-primary" href="/login">Ir para o login</a>}{status === 'ready' && !companies.length && <a className="fd-access-link" href="/vincular">Verificar vínculos pendentes da sua conta</a>}{status === 'mfa' && <a className="fd-primary" href="/app">Confirmar acesso</a>}{status === 'error' && <button className="fd-primary" type="button" onClick={() => { setStatus('loading'); setRevision(value => value + 1); }}>Tentar novamente</button>}{status === 'ready' && companies.map(company => <button className="fd-company-option" type="button" key={`${company.tenantId}:${company.id}`} onClick={() => setSelected(company)}><strong>{company.name}</strong><span>{company.tenantName}</span></button>)}</section></main>;
}
