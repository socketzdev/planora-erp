import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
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
  { key: 'ai', label: 'Planora AI', path: 'inteligencia', icon: <Sparkle/> },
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

export function FoodWorkspace({ company, onChangeCompany }: { company: FoodCompany; onChangeCompany?: () => void }) {
  const [section, setSection] = useState<FoodSection>(() => foodSectionFromSearch(window.location.search, navigation, 'overview'));
  useEffect(() => {
    const syncFromHistory = () => setSection(foodSectionFromSearch(window.location.search, navigation, 'overview'));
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
    // Na revalidação, não renderizar menus com permissões antigas.
    setMode('loading');
    setValidatedScope('');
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
      setSidebar(false);
      setMode('loading');
      setValidatedScope('');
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
  const activeSection=waiterMode?(section==='ai'?'ai':'tables'):section;
  const visibleNavigation=waiterMode?navigation.filter(item=>item.key==='tables'||item.key==='ai'):navigation;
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
    <div className="fd-access-actions"><Button className="fd-primary" type="button" onClick={()=>{roleCheckAt.current=Date.now();setRoleRevision(value=>value+1);}} variant="ghost">Verificar novamente</Button>
      <a className="fd-secondary" href="/login">Ir para login</a></div>
  </section></main>;
  return <div className={`fd-app${waiterMode?' fd-waiter-mode':''}`}>
    <a className="planora-skip-link" href="#food-content-main">Ir para o conteúdo principal</a>
    {sidebar && <Button className="fd-mobile-backdrop" aria-label="Fechar menu" type="button" onClick={() => setSidebar(false)} variant="ghost"/>}
    <aside ref={sidebarElement} id="fd-sidebar" className={`fd-sidebar${sidebar ? ' is-open' : ''}`}><div className="fd-brand"><span className="fd-brand-star" aria-hidden="true"><Asterisk size={27} weight="bold"/></span><FoodWordmark/><Button className="fd-mobile-close" type="button" aria-label="Fechar menu" onClick={() => setSidebar(false)} variant="ghost"><X size={19}/></Button></div><nav aria-label="Menu do Planora Food">{visibleNavigation.map((item, index) => <Button type="button" key={item.key} className={`${item.key === activeSection ? 'is-active' : ''}${index === 6 ? ' has-divider' : ''}`} aria-current={item.key === activeSection ? 'page' : undefined} onClick={() => navigate(item.key)} variant="ghost">{item.icon}<span>{item.label}</span></Button>)}</nav><div className="fd-sidebar-bottom"><div className="fd-plan"><span><Asterisk size={20} weight="bold"/> <strong>Planora Food</strong></span><p>Espaço da sua empresa.</p></div>{onChangeCompany && <Button type="button" className="fd-signout" onClick={onChangeCompany} variant="ghost">Trocar empresa</Button>}<a className="fd-signout" href="/configurar-celular">Segurança e celular</a><Button type="button" className="fd-signout" onClick={() => void signOut()} variant="ghost">Sair da conta</Button></div></aside>
    <div className="fd-main" inert={sidebar ? true : undefined}><header className="fd-topbar"><Button className="fd-brand-toggle" type="button" aria-label="Abrir menu do Planora Food" aria-expanded={sidebar} aria-controls="fd-sidebar" onClick={() => setSidebar(true)} variant="ghost"><span className="fd-brand-icon" aria-hidden="true"><Asterisk size={21} weight="bold"/></span><span className="fd-brand-name">Planora Food</span><CaretDown size={13} weight="bold" aria-hidden="true"/></Button><Button className="fd-menu-toggle" type="button" aria-label="Abrir menu" aria-expanded={sidebar} aria-controls="fd-sidebar" onClick={() => setSidebar(true)} variant="ghost"><List size={24}/></Button><div className="fd-top-location"><small>{waiterMode?'Área do garçom':'Workspace'}</small><strong>{waiterMode?'Atendimento':nav.label}</strong></div><form className="fd-global-search" onSubmit={event => { event.preventDefault(); if (matching[0]) navigate(matching[0].key); }}><MagnifyingGlass size={19}/><Label className="fd-sr" htmlFor="fd-global-search">Buscar no sistema</Label><Input ref={searchInput} id="fd-global-search" placeholder="Buscar no sistema..." value={search} onChange={event => setSearch(event.target.value)}/><kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd>{search.trim() && <div className="fd-search-results">{matching.length ? matching.map(item => <Button type="button" key={item.key} onClick={() => navigate(item.key)} variant="ghost">{item.icon}{item.label}</Button>) : <p>Nenhuma seção encontrada.</p>}</div>}</form><div className="fd-top-right"><span className="fd-demo-label"><span className="fd-demo-full">{waiterMode?'Painel do garçom':'Área da empresa'}</span><span className="fd-demo-short">{waiterMode?'Garçom':'Empresa'}</span></span><div className="fd-company"><span>{companyName.charAt(0).toLocaleUpperCase('pt-BR')}</span><div><strong>{companyName}</strong><small>Empresa autorizada</small></div>{onChangeCompany && <Button type="button" className="fd-company-change" onClick={onChangeCompany} variant="ghost">Trocar</Button>}</div></div></header>
      <main id="food-content-main" tabIndex={-1} className="fd-content">{message && <div className="fd-notice" role="status">{message}<Button type="button" aria-label="Fechar aviso" onClick={() => setMessage('')} variant="ghost"><X size={16}/></Button></div>}<Suspense fallback={<Card className="fd-access-card" role="status">Carregando módulo da empresa…</Card>}>{activeSection === 'overview' ? <OverviewPage company={company}/> : activeSection === 'tables' ? <MesasPage company={company}/> : activeSection === 'ai' ? <FoodAIPage company={company}/> : activeSection === 'menu' ? <CardapioPage company={company}/> : activeSection === 'orders' ? <OrdersPage company={company}/> : activeSection === 'finance' ? <FinancePage company={company}/> : activeSection === 'reports' ? <ReportsPage company={company}/> : activeSection === 'customers' ? <ClientesPage company={company}/> : activeSection === 'staff' ? <FoodStaffPage company={company}/> : activeSection === 'stock' ? <EstoquePage company={company}/> : activeSection === 'pos' ? <FoodPosPage company={company}/> : activeSection === 'delivery' ? <FoodDeliveryPage company={company}/> : activeSection === 'reservations' ? <FoodReservationsPage company={company}/> : activeSection === 'settings' ? <SettingsPage company={company}/> : <UnavailablePage section={nav.label} companyName={companyName}/>}</Suspense><p className="fd-footer-note">{waiterMode?'Atendimento da unidade · Comandas exigem confirmação de impressão no dispositivo.':'Dados lidos do banco da sua empresa. Nenhuma cobrança externa é disparada.'}</p></main>
      <nav className="fd-bottom-nav" aria-label="Navegação rápida do Planora Food">
        {waiterMode ? <>
          <Button type="button" className={activeSection==='tables'?'is-active':''} aria-current={activeSection==='tables'?'page':undefined} onClick={()=>navigate('tables')} variant="ghost">
            <Table size={22}/><span>Mesas</span>
          </Button>
          <Button type="button" className={activeSection==='ai'?'is-active':''} aria-current={activeSection==='ai'?'page':undefined} onClick={()=>navigate('ai')} variant="ghost">
            <Sparkle size={22}/><span>Planora AI</span>
          </Button>
          <Button type="button" aria-label="Abrir menu da conta" aria-controls="fd-sidebar" aria-expanded={sidebar} onClick={()=>setSidebar(true)} variant="ghost">
            <List size={22}/><span>Menu</span>
          </Button>
        </> : <>
        {([
          ['overview','Início',<House size={21}/>],
          ['tables','Mesas',<Table size={21}/>],
          ['orders','Pedidos',<Receipt size={21}/>],
          ['pos','PDV',<ShoppingCart size={21}/>],
        ] as const).map(([key,label,icon]) => <Button key={key} type="button" className={activeSection === key ? 'is-active' : ''} aria-current={activeSection === key ? 'page' : undefined} onClick={() => navigate(key)} variant="ghost">{icon}<span>{label}</span></Button>)}
        <Button type="button" aria-controls="fd-sidebar" aria-expanded={sidebar} onClick={() => setSidebar(true)} className={!['overview','tables','orders','pos'].includes(activeSection) ? 'is-active' : ''} variant="ghost"><List size={21}/><span>Mais</span></Button></>}
      </nav></div>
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
  return <main className="fd-access"><section className="fd-access-card"><div className="fd-brand"><FoodWordmark/></div><h1>{title}</h1><p>{status === 'loading' ? 'Verificando os acessos da sua conta.' : status === 'signed-out' ? 'Faça login para acessar a área da sua empresa.' : status === 'mfa' ? 'Conclua a verificação da conta antes de abrir a empresa.' : status === 'restricted' ? 'Sua conta não tem permissão para consultar esta área.' : status === 'error' ? 'Verifique a conexão e tente novamente.' : companies.length ? 'Você verá apenas empresas vinculadas à sua conta.' : 'O vínculo e o provisionamento precisam estar concluídos para liberar o acesso.'}</p>{status === 'signed-out' && <a className="fd-primary" href="/login">Ir para o login</a>}{status === 'ready' && !companies.length && <a className="fd-access-link" href="/vincular">Verificar vínculos pendentes da sua conta</a>}{status === 'mfa' && <a className="fd-primary" href="/app">Confirmar acesso</a>}{status === 'error' && <Button className="fd-primary" type="button" onClick={() => { setStatus('loading'); setRevision(value => value + 1); }} variant="ghost">Tentar novamente</Button>}{status === 'ready' && companies.map(company => <Button className="fd-company-option" type="button" key={`${company.tenantId}:${company.id}`} onClick={() => setSelected(company)} variant="ghost"><strong>{company.name}</strong><span>{company.tenantName}</span></Button>)}</section></main>;
}
