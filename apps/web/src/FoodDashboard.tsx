import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Asterisk, Bell, CaretDown, ChartBar, ChartLineUp, ChefHat, Crown, ForkKnife, GearSix, House, List, MagnifyingGlass, Motorcycle, Package, Question, Receipt, ShoppingCart, Desk as Table, UsersThree, X } from '@phosphor-icons/react';
import { CompanyOverviewPage, CustomersPage, KitchenPage, OrdersPage, OverviewPage, PosPage, ReportsPage, TablesPage, UnavailablePage } from './FoodDashboardPages';
import { initialOrders, type FoodSection, type Order } from './food-dashboard-data';
import { FoodAccessError, getFoodCompanies, type FoodCompany } from './food-company-access.mjs';
import { FoodRealTables } from './FoodRealTables';
import { FoodRealProducts } from './FoodRealProducts';
import './food-dashboard.css';

type NavItem = { key: FoodSection; label: string; path: string; icon: ReactNode };
const navigation: NavItem[] = [
  { key: 'overview', label: 'Visão geral', path: 'visao-geral', icon: <House/> },
  { key: 'tables', label: 'Mesas', path: 'mesas', icon: <Table/> },
  { key: 'orders', label: 'Pedidos', path: 'pedidos', icon: <Receipt/> },
  { key: 'pos', label: 'PDV (Balcão)', path: 'pdv', icon: <ShoppingCart/> },
  { key: 'menu', label: 'Cardápio', path: 'cardapio', icon: <ForkKnife/> },
  { key: 'kitchen', label: 'Cozinha', path: 'cozinha', icon: <ChefHat/> },
  { key: 'delivery', label: 'Entregas', path: 'entregas', icon: <Motorcycle/> },
  { key: 'customers', label: 'Clientes', path: 'clientes', icon: <UsersThree/> },
  { key: 'stock', label: 'Estoque', path: 'estoque', icon: <Package/> },
  { key: 'finance', label: 'Financeiro', path: 'financeiro', icon: <ChartLineUp/> },
  { key: 'reports', label: 'Relatórios', path: 'relatorios', icon: <ChartBar/> },
  { key: 'settings', label: 'Configurações', path: 'configuracoes', icon: <GearSix/> },
];
const previewBase = '/preview/food/painel';
function currentPage(): FoodSection {
  const slug = window.location.pathname.slice(previewBase.length).replace(/^\/+|\/+$/g, '');
  return navigation.find(item => item.path === slug)?.key ?? 'overview';
}

export function FoodWorkspace({ demo, companyName, company, onChangeCompany }: { demo: boolean; companyName: string; company?: FoodCompany; onChangeCompany?: () => void }) {
  const [section, setSection] = useState<FoodSection>(demo ? currentPage : 'overview');
  const [orders, setOrders] = useState<Order[]>(() => initialOrders.map(order => ({ ...order, items: order.items.map(item => ({ ...item })) })));
  const [sidebar, setSidebar] = useState(false); const [search, setSearch] = useState(''); const [message, setMessage] = useState('');
  const searchInput = useRef<HTMLInputElement>(null); const sidebarElement = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!demo) return;
    const handle = () => setSection(currentPage());
    window.addEventListener('popstate', handle);
    return () => window.removeEventListener('popstate', handle);
  }, [demo]);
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
    setSection(next); setSidebar(false); setSearch(''); setMessage('');
    if (demo) {
      const item = navigation.find(entry => entry.key === next)!;
      const nextUrl = next === 'overview' ? previewBase : `${previewBase}/${item.path}`;
      if (window.location.pathname !== nextUrl) window.history.pushState({}, '', nextUrl);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  const nav = navigation.find(item => item.key === section)!;
  const available = demo && ['overview', 'tables', 'orders', 'pos', 'kitchen', 'customers', 'reports'].includes(section);
  const matching = search.trim() ? navigation.filter(item => item.label.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'))) : [];
  return <div className="fd-app">
    {sidebar && <button className="fd-mobile-backdrop" aria-label="Fechar menu" type="button" onClick={() => setSidebar(false)}/>}
    <aside ref={sidebarElement} id="fd-sidebar" className={`fd-sidebar${sidebar ? ' is-open' : ''}`}><div className="fd-brand"><span><Asterisk size={22} weight="bold"/></span><strong>Planora Food</strong><CaretDown size={15}/><button className="fd-mobile-close" type="button" aria-label="Fechar menu" onClick={() => setSidebar(false)}><X size={19}/></button></div><nav aria-label="Menu do Planora Food">{navigation.map((item, index) => <button type="button" key={item.key} className={`${item.key === section ? 'is-active' : ''}${index === 5 ? ' has-divider' : ''}`} aria-current={item.key === section ? 'page' : undefined} onClick={() => navigate(item.key)}>{item.icon}<span>{item.label}</span>{demo && item.key === 'orders' && <b>3</b>}</button>)}</nav><div className="fd-sidebar-bottom"><div className="fd-plan"><span><Crown size={20} weight="fill"/> <strong>{demo ? 'Plano Pro' : 'Planora Food'}</strong></span><p>{demo ? 'Recursos completos para o seu negócio.' : 'Espaço da sua empresa.'}</p>{demo && <span className="fd-plan-demo">Exemplo de plano</span>}</div>{!demo && onChangeCompany && <button type="button" className="fd-signout" onClick={onChangeCompany}>Trocar empresa</button>}{!demo && <button type="button" className="fd-signout" onClick={() => void signOut()}>Sair da conta</button>}</div></aside>
    <div className="fd-main" inert={sidebar ? true : undefined}><header className="fd-topbar"><button className="fd-menu-toggle" type="button" aria-label="Abrir menu" aria-expanded={sidebar} aria-controls="fd-sidebar" onClick={() => setSidebar(true)}><List size={24}/></button><form className="fd-global-search" onSubmit={event => { event.preventDefault(); if (matching[0]) navigate(matching[0].key); }}><MagnifyingGlass size={19}/><label className="fd-sr" htmlFor="fd-global-search">Buscar no sistema</label><input ref={searchInput} id="fd-global-search" placeholder="Buscar no sistema..." value={search} onChange={event => setSearch(event.target.value)}/><kbd>⌘K</kbd>{search.trim() && <div className="fd-search-results">{matching.length ? matching.map(item => <button type="button" key={item.key} onClick={() => navigate(item.key)}>{item.icon}{item.label}</button>) : <p>Nenhuma seção encontrada.</p>}</div>}</form><div className="fd-top-right"><span className="fd-demo-label"><span className="fd-demo-full">{demo ? 'Prévia · dados fictícios' : 'Área da empresa'}</span><span className="fd-demo-short">{demo ? 'Prévia' : 'Empresa'}</span></span><button type="button" className="fd-header-icon" aria-label="Notificações" onClick={() => setMessage('As notificações ainda não estão disponíveis.')}><Bell size={20}/></button><button type="button" className="fd-header-icon" aria-label="Ajuda" onClick={() => setMessage('Esta área está em desenvolvimento.')}><Question size={20}/></button><div className="fd-company"><span>{demo ? <img src="/images/food/pizzaria-exemplo.webp" alt=""/> : companyName.charAt(0).toLocaleUpperCase('pt-BR')}</span><div><strong>{companyName}</strong><small>{demo ? 'Empresa de exemplo' : 'Empresa autorizada'}</small></div>{onChangeCompany && <button type="button" className="fd-company-change" onClick={onChangeCompany}>Trocar</button>}</div></div></header>
      <main className="fd-content">{message && <div className="fd-notice" role="status">{message}<button type="button" aria-label="Fechar aviso" onClick={() => setMessage('')}><X size={16}/></button></div>}{!demo && section === 'overview' ? <CompanyOverviewPage companyName={companyName}/> : !demo && section === 'tables' && company ? <FoodRealTables company={company}/> : !demo && section === 'menu' && company ? <FoodRealProducts company={company}/> : !available ? <UnavailablePage section={nav.label} companyName={companyName}/> : section === 'overview' ? <OverviewPage navigate={navigate}/> : section === 'tables' ? <TablesPage/> : section === 'orders' ? <OrdersPage orders={orders} setOrders={setOrders} navigate={navigate}/> : section === 'pos' ? <PosPage/> : section === 'kitchen' ? <KitchenPage orders={orders} setOrders={setOrders}/> : section === 'customers' ? <CustomersPage/> : <ReportsPage/>}<p className="fd-footer-note">{demo ? 'Prévia interativa com dados fictícios. Alterações não são salvas e nenhum pagamento é realizado.' : 'Indicadores, comandas, pedidos e pagamentos dependem de integração.'}</p></main></div>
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
  if (status === 'ready' && selected) return <FoodWorkspace demo={false} companyName={selected.name} company={selected} onChangeCompany={companies.length > 1 ? () => setSelected(null) : undefined}/>;
  const title = status === 'loading' ? 'Carregando sua empresa…' : status === 'signed-out' ? 'Entre para continuar' : status === 'restricted' ? 'Acesso indisponível' : status === 'mfa' ? 'Confirme sua verificação' : status === 'error' ? 'Não foi possível carregar suas empresas' : companies.length ? 'Escolha sua empresa' : 'Sua empresa ainda não está disponível';
  return <main className="fd-access"><section className="fd-access-card"><div className="fd-brand"><span><Asterisk size={22} weight="bold"/></span><strong>Planora Food</strong></div><h1>{title}</h1><p>{status === 'loading' ? 'Verificando os acessos da sua conta.' : status === 'signed-out' ? 'Faça login para acessar a área da sua empresa.' : status === 'mfa' ? 'Conclua a verificação da conta antes de abrir a empresa.' : status === 'restricted' ? 'Sua conta não tem permissão para consultar esta área.' : status === 'error' ? 'Verifique a conexão e tente novamente.' : companies.length ? 'Você verá apenas empresas vinculadas à sua conta.' : 'O vínculo e o provisionamento precisam estar concluídos para liberar o acesso.'}</p>{status === 'signed-out' && <a className="fd-primary" href="/login">Ir para o login</a>}{status === 'mfa' && <a className="fd-primary" href="/app">Confirmar acesso</a>}{status === 'error' && <button className="fd-primary" type="button" onClick={() => { setStatus('loading'); setRevision(value => value + 1); }}>Tentar novamente</button>}{status === 'ready' && companies.map(company => <button className="fd-company-option" type="button" key={`${company.tenantId}:${company.id}`} onClick={() => setSelected(company)}><strong>{company.name}</strong><span>{company.tenantName}</span></button>)}</section></main>;
}
