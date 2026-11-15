import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "@/components/ui/collapsible";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
const PlatformOverview = lazy(() => import('./PlatformOverview'));
const PlatformCompanies = lazy(() => import('./PlatformCompanies'));
const PlatformCompanyCreate = lazy(() => import('./PlatformCompanyCreate'));
import type { CompanyDraftStore } from './PlatformCompanyCreate';
const PlatformCompanyDetails = lazy(() => import('./PlatformCompanyDetails'));
const PlatformSessions = lazy(() => import('./PlatformSessions'));
const PlatformOperations = lazy(() => import('./PlatformOperations'));
const PlatformAIPage = lazy(() => import('./PlatformAIPage'));
const PlatformTotpSetup = lazy(() => import('./PlatformTotpSetup'));
const PlatformPlans = lazy(() => import('./PlatformPlans'));
const PlatformContracts = lazy(() => import('./PlatformContracts'));
import { Icon, navigation } from './PlatformNavigation';
const PlatformSecurityPage = lazy(() => import('./PlatformSections').then(module => ({ default: module.PlatformSecurityPage })));
const PlatformCatalogPage = lazy(() => import('./PlatformSections').then(module => ({ default: module.PlatformCatalogPage })));
import type { Ecosystem, PlatformRole } from './PlatformSections';



export default function PlatformShell({ permissions, viewerId, draftStore, onAccessChange, mfaLimited }: {permissions: string[]; viewerId: string; draftStore:CompanyDraftStore; onAccessChange: () => void; mfaLimited:boolean}) {
  const catalogAllowed = permissions.includes('platform.catalog.read');
  const overviewAllowed = permissions.includes('platform.overview.read');
  const securityAllowed = permissions.includes('platform.access.read');
  const sessionsAllowed = permissions.includes('platform.sessions.manage');
  const companiesAllowed = permissions.includes('platform.companies.read');
  const plansAllowed = permissions.includes('platform.commercial.read');
  const plansManageAllowed = permissions.includes('platform.commercial.manage');
  const companyDetailsAllowed = permissions.includes('platform.companies.details.read');
  const companyCreateAllowed = permissions.includes('platform.companies.create');
  const companyEditAllowed = permissions.includes('platform.companies.edit');
  const companyActivateAllowed = permissions.includes('platform.companies.activate');
  const companyOwnerAllowed = permissions.includes('platform.companies.owner');
  const catalogPage = window.location.pathname.replace(/\/$/, '') === '/app/ecossistemas';
  const securityPage = window.location.pathname.replace(/\/$/, '') === '/app/seguranca';
  const totpPage = window.location.pathname.replace(/\/$/, '') === '/app/autenticador';
  const sessionsPage = window.location.pathname.replace(/\/$/, '') === '/app/sessoes';
  const operationsPage = window.location.pathname.replace(/\/$/, '') === '/app/operacoes';
  const aiPage = window.location.pathname.replace(/\/$/, '') === '/app/ai';
  const plansPage = window.location.pathname.replace(/\/$/, '') === '/app/planos';
  const contractsPage = window.location.pathname.replace(/\/$/, '') === '/app/assinaturas';
  const companyCreatePage = window.location.pathname.replace(/\/$/, '') === '/app/empresas/nova';
  const companyDetail = /^\/app\/empresas\/([0-9a-f-]{36})\/([0-9a-f-]{36})$/i.exec(window.location.pathname.replace(/\/$/, ''));
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [companyRefreshKey, setCompanyRefreshKey] = useState(0);
  const companyOptionsAllowed = (companyCreatePage && companyCreateAllowed) || (Boolean(companyDetail) && companyEditAllowed) || (quickCreateOpen && companyCreateAllowed);
  const formCatalogAllowed = catalogAllowed || companyOptionsAllowed;
  const companiesPage = companyCreatePage || Boolean(companyDetail) || window.location.pathname.replace(/\/$/, '') === '/app/empresas';
  const selected = new URLSearchParams(window.location.search).get('ecossistema') ?? '';
  const [catalog, setCatalog] = useState<Ecosystem[] | null>(null);
  const [catalogError, setCatalogError] = useState(false);
  const [roles, setRoles] = useState<PlatformRole[] | null>(null);
  const [rolesError, setRolesError] = useState(false);
  const [rolesLoading, setRolesLoading] = useState(false);
  const [rolesUpdatedAt, setRolesUpdatedAt] = useState<Date | null>(null);
  const rolesRequest = useRef(0);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileFirstLink = useRef<HTMLAnchorElement>(null);
  const mobileMenuButton = useRef<HTMLButtonElement>(null);
  const mobileFirstGroup = useRef<HTMLButtonElement>(null);
  const [openGroups, setOpenGroups] = useState(() => new Set(['Visão geral', 'Clientes', ...(catalogPage || plansPage || contractsPage || (!overviewAllowed && catalogAllowed) ? ['Comercial'] : []), ...(securityPage || sessionsPage || (!overviewAllowed && !catalogAllowed && securityAllowed) ? ['Administração'] : []),...((operationsPage||aiPage)?['Operações']:[])]));
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  function openSearch() { setSearchOpen(true); }
  const [filter, setFilter] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [error, setError] = useState('');
  const [dark, setDark] = useState(() => { try { return window.localStorage.getItem('planora-theme') === 'dark'; } catch { return false; } });
  async function loadCatalog(signal?: AbortSignal) {
    try {
      const response = await fetch(catalogAllowed ? '/api/platform/ecosystems' : '/api/platform/company-options', { credentials:'include', signal });
      if ([401,403,428].includes(response.status)) { setCatalog(null); setCatalogError(true); onAccessChange(); return; }
      if (!response.ok) throw new Error('catálogo indisponível');
      const data: {ecosystems: Ecosystem[]} = await response.json();
      setCatalog(data.ecosystems.map(item => ({...item, description:item.description ?? '', modules:item.modules ?? []}))); setCatalogError(false);
    } catch (cause) { if (!(cause instanceof DOMException && cause.name === 'AbortError')) setCatalogError(true); }
  }
  async function loadRoles(signal?: AbortSignal) {
    const request = ++rolesRequest.current;
    setRolesLoading(true); setRolesError(false);
    try {
      const response = await fetch('/api/platform/roles', { credentials:'include', signal });
      if (request !== rolesRequest.current || signal?.aborted) return;
      if ([401,403,428].includes(response.status)) { setRoles(null); setRolesUpdatedAt(null); setRolesError(true); onAccessChange(); return; }
      if (!response.ok) throw new Error('papéis indisponíveis');
      const data: {roles: PlatformRole[]} = await response.json();
      if (request === rolesRequest.current && !signal?.aborted) { setRoles(data.roles); setRolesUpdatedAt(new Date()); }
    } catch (cause) { if (request === rolesRequest.current && !(cause instanceof DOMException && cause.name === 'AbortError')) { setRoles(null); setRolesUpdatedAt(null); setRolesError(true); } }
    finally { if (request === rolesRequest.current && !signal?.aborted) setRolesLoading(false); }
  }
  useEffect(() => { const controller = new AbortController(); if (formCatalogAllowed) void loadCatalog(controller.signal); else { setCatalog(null); setCatalogError(false); } return () => controller.abort(); }, [catalogAllowed, formCatalogAllowed]);
  useEffect(() => {
    const controller = new AbortController();
    if (!securityAllowed || !securityPage) { rolesRequest.current++; setRoles(null); setRolesError(false); setRolesLoading(false); setRolesUpdatedAt(null); return () => controller.abort(); }
    const refresh = () => { if (document.visibilityState === 'visible') void loadRoles(controller.signal); };
    refresh(); const timer = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh); window.addEventListener('focus', refresh);
    return () => { rolesRequest.current++; controller.abort(); window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); window.removeEventListener('focus', refresh); };
  }, [securityAllowed, securityPage]);
  // Desktop transition must not leave a mobile modal on top of the workspace.
  useEffect(() => {
    const media = window.matchMedia('(min-width: 701px)');
    const closeOnDesktop = () => { if (media.matches) setMobileOpen(false); };
    media.addEventListener('change', closeOnDesktop);
    return () => media.removeEventListener('change', closeOnDesktop);
  }, []);
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); openSearch(); }
      if (event.key === 'Escape') setSearchOpen(false);
    };
    window.addEventListener('keydown', handleKey); return () => window.removeEventListener('keydown', handleKey);
  }, []);
  function toggleTheme() { setDark(previous => { try { window.localStorage.setItem('planora-theme', previous ? 'light' : 'dark'); } catch { /* Theme still changes for this session. */ } return !previous; }); }
  async function signOut() {
    setSigningOut(true); setError('');
    try {
      const res = await fetch('/api/auth/sign-out', { method:'POST', credentials:'include', headers:{'Content-Type':'application/json'}, body:'{}' });
      if (!res.ok) throw new Error('Falha ao sair');
      window.location.assign('/login');
    } catch { setError('Não foi possível sair. Tente novamente.'); setSigningOut(false); }
  }
  const query = filter.trim().toLocaleLowerCase('pt-BR');
  const visibleCatalog = (catalog ?? []).filter(item => (!selected || item.id === selected) && (!query || [item.name,item.description,...item.segments.map(segment=>segment.name),...item.modules.map(module=>module.name)].some(value=>value.toLocaleLowerCase('pt-BR').includes(query))));
  const pageLinks = [...(overviewAllowed ? [{name:'Dashboard',href:'/app'}] : []),...(companiesAllowed ? [{name:'Empresas',href:'/app/empresas'}] : []),...(companyCreateAllowed ? [{name:'Criar empresa',href:'/app/empresas/nova'}] : []),...(catalogAllowed ? [{name:'Produtos e módulos',href:'/app/ecossistemas'},...(catalog ?? []).map(item=>({name:item.name,href:`/app/ecossistemas?ecossistema=${encodeURIComponent(item.id)}`}))] : []),...(securityAllowed ? [{name:'Segurança e permissões',href:'/app/seguranca'}] : []),...(sessionsAllowed ? [{name:'Minhas sessões',href:'/app/sessoes'}] : []),...(companiesAllowed ? [{name:'Centro de operações',href:'/app/operacoes'},{name:'Planora AI',href:'/app/ai'}] : []),...(plansAllowed ? [{name:'Planos comerciais',href:'/app/planos'},{name:'Assinaturas e contratos',href:'/app/assinaturas'}] : [])].filter(item=>item.name.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR')));
  // Keep one navigation definition for the docked sidebar and mobile Sheet.
  const renderNavigation = () => (<>

      <div className="platform-sidebar-head"><a className="platform-brand" href="/app"><span className="platform-mark">✳</span><span className="platform-brand-copy">planora<small>SUPERADMIN</small></span></a><Button className="platform-collapse" type="button" onClick={()=>setCollapsed(!collapsed)} aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'} variant="ghost"><Icon name="menu"/></Button><Button className="platform-mobile-close" type="button" onClick={()=>setMobileOpen(false)} aria-label="Fechar navegação" variant="ghost"><span aria-hidden="true">×</span></Button></div>
      <Card className="platform-workspace-card"><span className="platform-workspace-symbol"><Icon name="shield"/></span><span><strong>Superadmin</strong><small>Controle da plataforma</small></span></Card><div className="platform-menu-label">ÁREAS DA PLATAFORMA</div>
      <nav className="platform-nav" aria-label="Áreas da plataforma">{navigation.map((group,index)=>{
        const opened = openGroups.has(group.label);
        return <Collapsible key={group.label} open={opened}
          onOpenChange={open=>setOpenGroups(previous=>{
            const next=new Set(previous);
            if(open) next.add(group.label); else next.delete(group.label);
            return next;
          })} className="platform-nav-group">
          <CollapsibleTrigger asChild><Button ref={index === 0 ? mobileFirstGroup : undefined}
            className="platform-group-toggle" type="button" aria-expanded={opened}
            title={group.label} variant="ghost">
            <Icon name={group.icon}/><span>{group.label}</span><i aria-hidden="true">{opened ? '−' : '+'}</i>
          </Button></CollapsibleTrigger>
          <CollapsibleContent className="platform-group-items">{group.items.map(item=>{
            const allowed = item.href === '/app' ? overviewAllowed : item.href === '/app/empresas' ? companiesAllowed : item.href === '/app/ecossistemas' ? catalogAllowed : item.href === '/app/seguranca' ? securityAllowed : item.href === '/app/sessoes' ? sessionsAllowed : item.href === '/app/operacoes' ? companiesAllowed : item.href === '/app/ai' ? companiesAllowed : item.href === '/app/planos' ? plansAllowed : item.href === '/app/assinaturas' ? plansAllowed : false;
            const active = item.href === '/app' ? !catalogPage && !securityPage && !sessionsPage && !companiesPage && !operationsPage && !aiPage && !plansPage && !contractsPage : item.href === '/app/empresas' ? companiesPage : item.href === '/app/ecossistemas' ? catalogPage : item.href === '/app/seguranca' ? securityPage : item.href === '/app/operacoes' ? operationsPage : item.href === '/app/ai' ? aiPage : item.href === '/app/planos' ? plansPage : item.href === '/app/assinaturas' ? contractsPage : item.href === '/app/sessoes' && sessionsPage;
            const first = (item.href === '/app' && overviewAllowed) || (item.href === '/app/empresas' && !overviewAllowed && companiesAllowed) || (item.href === '/app/ecossistemas' && !overviewAllowed && !companiesAllowed && catalogAllowed) || (item.href === '/app/planos' && !overviewAllowed && !companiesAllowed && !catalogAllowed && plansAllowed) || (item.href === '/app/seguranca' && !overviewAllowed && !companiesAllowed && !catalogAllowed && !plansAllowed && securityAllowed);
            return item.href && allowed ? <a ref={first ? mobileFirstLink : undefined} key={item.label} href={item.href} title={item.label} aria-current={active ? 'page' : undefined} className={active ? 'platform-nav-current' : 'platform-nav-link'}><Icon name={item.icon}/><span>{item.label}</span></a> : <span key={item.label} className="platform-nav-disabled" aria-disabled="true" title={`${item.label}: ${item.href ? 'sem permissão' : 'em desenvolvimento'}`}><Icon name={item.icon}/><span>{item.label}</span><small>{item.href ? 'Sem acesso' : 'Em breve'}</small></span>;
          })}</CollapsibleContent>
        </Collapsible>;
      })}</nav>
      <div className="platform-side-bottom"><span className="platform-side-icon"><Icon name="shield"/></span><div><strong>Área interna</strong><small>Acesso protegido</small></div></div>
    
  </>);
  return <div className={`platform-layout${collapsed ? ' is-collapsed' : ''}`} data-theme={dark ? 'dark' : 'light'}>
    <a className="planora-skip-link" href="#platform-content-main">Ir para o conteúdo principal</a>
    <aside id="platform-navigation" className="platform-sidebar" aria-label="Navegação da plataforma">
      {renderNavigation()}
    </aside>
    <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
      <SheetContent id="platform-mobile-navigation" side="left" showCloseButton={false}
        overlayClassName="platform-mobile-sheet-overlay"
        container={document.querySelector<HTMLElement>('.platform-layout')}
        className="platform-sidebar is-open platform-mobile-sheet"
        aria-label="Menu de navegação do Superadmin"
        onOpenAutoFocus={event=>{
          event.preventDefault();
          (mobileFirstLink.current ?? mobileFirstGroup.current)?.focus();
        }}
        onCloseAutoFocus={event=>{
          event.preventDefault();
          mobileMenuButton.current?.focus();
        }}>
        <SheetTitle className="sr-only">Menu de navegação do Superadmin</SheetTitle>
        {renderNavigation()}
      </SheetContent>
    </Sheet>
    <div className="platform-content" inert={mobileOpen ? true : undefined}><header className="platform-topbar"><div className="platform-top-left"><Button ref={mobileMenuButton} className="platform-mobile-menu" type="button" onClick={()=>setMobileOpen(!mobileOpen)} aria-label={mobileOpen ? 'Fechar menu' : 'Abrir menu'} aria-expanded={mobileOpen} aria-controls="platform-mobile-navigation" variant="ghost"><Icon name="menu"/></Button><div className="platform-breadcrumb">Plataforma <span>/</span> {companyCreatePage ? 'Empresas / Criar empresa' : companyDetail ? 'Empresas / Detalhes' : companiesPage ? 'Empresas' : catalogPage ? 'Produtos e módulos' : securityPage ? 'Segurança' : sessionsPage ? 'Minhas sessões' : totpPage ? 'Autenticador' : operationsPage ? 'Centro de operações' : aiPage ? 'Planora AI' : plansPage ? 'Planos comerciais' : contractsPage ? 'Assinaturas e contratos' : 'Dashboard'}</div></div><div className="platform-top-actions"><Button className="platform-search-trigger" type="button" onClick={openSearch} aria-label="Buscar páginas" variant="ghost"><Icon name="search"/><span>Buscar páginas</span><kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd></Button><Button className="platform-icon-button" type="button" onClick={toggleTheme} aria-label={dark ? 'Ativar tema claro' : 'Ativar tema escuro'} variant="ghost"><Icon name={dark ? 'sun' : 'moon'}/></Button><DropdownMenu open={accountOpen} onOpenChange={setAccountOpen}>
  <DropdownMenuTrigger asChild>
    <Button className="platform-icon-button platform-account-trigger" type="button"
      aria-label="Abrir menu da conta" variant="ghost">
      <Icon name="person"/>
    </Button>
  </DropdownMenuTrigger>
  <DropdownMenuContent container={document.querySelector<HTMLElement>('.platform-layout')}
    align="end" sideOffset={10} id="platform-account-menu" className="platform-account-menu"
    aria-label="Conta da plataforma">
    <div className="platform-account-head">
      <span className="platform-account-avatar" aria-hidden="true"><Icon name="person"/></span>
      <span><strong>Conta da plataforma</strong><small>{mfaLimited?'Consulta temporária':'Sessão verificada'}</small></span>
    </div>
    <DropdownMenuSeparator className="platform-account-separator"/>
    <DropdownMenuItem asChild className="platform-account-item">
      <a href="/configurar-celular"><Icon name="shield"/>Segurança e celular</a>
    </DropdownMenuItem>
    {mfaLimited&&<DropdownMenuItem asChild className="platform-account-item">
      <a href="/app/autenticador"><Icon name="shield"/>Ativar autenticador</a>
    </DropdownMenuItem>}
    {sessionsAllowed&&<DropdownMenuItem asChild className="platform-account-item">
      <a href="/app/sessoes"><Icon name="monitor"/>Minhas sessões</a>
    </DropdownMenuItem>}
    <DropdownMenuItem className="platform-account-item" disabled={signingOut}
      onSelect={()=>{setAccountOpen(false);void signOut();}}>
      <Icon name="logout"/>{signingOut?'Saindo…':'Sair da conta'}
    </DropdownMenuItem>
  </DropdownMenuContent>
</DropdownMenu><Button className="platform-signout" type="button" onClick={signOut} disabled={signingOut} aria-label={signingOut ? 'Saindo' : 'Sair da conta'} variant="ghost"><Icon name="logout"/><span>{signingOut ? 'Saindo…' : 'Sair'}</span></Button></div></header>
      <main id="platform-content-main" tabIndex={-1} className="platform-main">
       {error && <p className="platform-error" role="alert">{error}</p>}
       {mfaLimited&&<div className="platform-mfa-limited" role="status"><div><strong>Autenticador não ativado</strong><p>Você está no modo de consulta por até 1 hora. Para cadastrar empresas, alterar dados ou gerenciar sessões, ative a verificação em duas etapas.</p></div><a href="/app/autenticador">Configurar agora</a></div>}
        <Suspense fallback={<div className="platform-empty-state" role="status">Carregando módulo autorizado…</div>}>
        {totpPage ? <section className="platform-totp-page">
          <p className="platform-eyebrow">SEGURANÇA DA CONTA</p>
          <h1>Aplicativo autenticador</h1>
          {mfaLimited?<><p>Ative a proteção quando estiver pronto. Você poderá escanear o QR Code ou copiar a chave manual.</p><PlatformTotpSetup onConfigured={onAccessChange}/></>
            :<p role="status">Seu autenticador está configurado. A verificação continuará sendo exigida ao entrar no Superadmin.</p>}
        </section> : contractsPage ? plansAllowed ? <PlatformContracts viewerId={viewerId} canManage={plansManageAllowed} onAccessChange={onAccessChange}/> : <div className="platform-empty-state" role="status">Seu perfil não tem acesso aos contratos comerciais.</div> : plansPage ? plansAllowed ? <PlatformPlans viewerId={viewerId} canManage={plansManageAllowed} onAccessChange={onAccessChange}/> : <div className="platform-empty-state" role="status">Seu perfil não tem acesso aos planos comerciais.</div> : aiPage ? companiesAllowed ? <PlatformAIPage onAccessChange={onAccessChange}/> : <div className="platform-empty-state" role="status">Seu perfil não tem acesso ao Planora AI.</div> : operationsPage ? companiesAllowed ? <PlatformOperations viewerId={viewerId} onAccessChange={onAccessChange} canViewDetails={companyDetailsAllowed} canRetry={companyEditAllowed}/> : <div className="platform-empty-state" role="status">Seu perfil não tem acesso ao centro de operações.</div> : sessionsPage ? sessionsAllowed ? <PlatformSessions viewerId={viewerId} onAccessChange={onAccessChange}/> : <div className="platform-empty-state" role="status">Seu perfil não tem permissão para gerenciar sessões.</div> : companyCreatePage ? companyCreateAllowed ? <PlatformCompanyCreate viewerId={viewerId} draftStore={draftStore} catalog={catalog} catalogAllowed={formCatalogAllowed} catalogError={catalogError} reloadCatalog={()=>void loadCatalog()} onAccessChange={onAccessChange} directoryAllowed={companiesAllowed}/> : <div className="platform-empty-state" role="status">Seu perfil não tem permissão para cadastrar empresas.</div> : companyDetail ? companyDetailsAllowed ? <PlatformCompanyDetails viewerId={viewerId} draftStore={draftStore} tenantId={companyDetail[1]} companyId={companyDetail[2]} canEdit={companyEditAllowed} canActivate={companyActivateAllowed} canOwner={companyOwnerAllowed} catalog={catalog} catalogAllowed={formCatalogAllowed} catalogError={catalogError} reloadCatalog={()=>void loadCatalog()} onAccessChange={onAccessChange}/> : <div className="platform-empty-state" role="status">Seu perfil não tem permissão para consultar empresas.</div> : companiesPage ? companiesAllowed ? <PlatformCompanies onAccessChange={onAccessChange} canCreate={companyCreateAllowed} canViewDetails={companyDetailsAllowed} onCreate={()=>setQuickCreateOpen(true)} refreshKey={companyRefreshKey}/> : <div className="platform-empty-state" role="status">Seu perfil não tem permissão para consultar empresas.</div> : securityPage ? !securityAllowed ? <div className="platform-empty-state" role="status">Seu perfil não tem permissão para consultar papéis e permissões.</div> : <PlatformSecurityPage roles={roles} rolesError={rolesError} rolesLoading={rolesLoading} rolesUpdatedAt={rolesUpdatedAt} onReload={()=>void loadRoles()}/> : !catalogPage && !overviewAllowed ? <div className="platform-empty-state" role="status">Seu perfil não tem permissão para acessar a visão geral. {companiesAllowed && <a href="/app/empresas">Abrir empresas</a>} {catalogAllowed && <a href="/app/ecossistemas">Abrir ecossistemas</a>} {securityAllowed && <a href="/app/seguranca">Abrir segurança</a>} {companiesAllowed && <a href="/app/operacoes">Abrir operações</a>} {plansAllowed && <a href="/app/planos">Abrir planos</a>} {plansAllowed && <a href="/app/assinaturas">Abrir contratos</a>}</div> : catalogPage && !catalogAllowed ? <div className="platform-empty-state" role="status">Seu perfil não tem permissão para acessar o catálogo.</div> : catalogPage ? <PlatformCatalogPage selected={selected} catalogError={catalogError} catalog={catalog} visibleCatalog={visibleCatalog} filter={filter} query={query} onFilterChange={setFilter} onReload={()=>void loadCatalog()}/> : <PlatformOverview catalog={catalog} catalogAllowed={catalogAllowed} catalogError={catalogError} reloadCatalog={()=>void loadCatalog()} securityAllowed={securityAllowed} companiesAllowed={companiesAllowed} onAccessChange={onAccessChange} companyCreateAllowed={companyCreateAllowed} onCreate={()=>setQuickCreateOpen(true)} refreshKey={companyRefreshKey}/>}
        </Suspense>
        <footer className="platform-footer"><span>Planora · Console da plataforma</span><span>Acesso protegido · Em desenvolvimento</span></footer>
      </main></div>
    {quickCreateOpen && companyCreateAllowed && <Suspense fallback={<div className="company-quick-loading" role="status">Preparando cadastro…</div>}>
      <PlatformCompanyCreate key="food-quick-create" quick viewerId={viewerId} draftStore={draftStore}
        catalog={catalog} catalogAllowed={formCatalogAllowed} catalogError={catalogError}
        reloadCatalog={()=>void loadCatalog()} onAccessChange={onAccessChange} directoryAllowed={companyDetailsAllowed}
        onCreated={()=>setCompanyRefreshKey(previous=>previous+1)}
        onClose={()=>setQuickCreateOpen(false)}/>
    </Suspense>}
    <Dialog open={searchOpen} onOpenChange={setSearchOpen}><DialogContent container={document.querySelector<HTMLElement>('.platform-layout')}
      showCloseButton={false} className="platform-search-dialog" aria-labelledby="search-title">
      <DialogTitle className="sr-only">Buscar páginas do console</DialogTitle><div className="platform-search-head"><Icon name="search"/><Label htmlFor="platform-search" id="search-title" className="sr-only">Buscar páginas do console</Label><Input id="platform-search" autoFocus placeholder="Buscar páginas do console…" value={search} onChange={event=>setSearch(event.target.value)}/><Button type="button" onClick={()=>setSearchOpen(false)} aria-label="Fechar busca" variant="ghost">Esc</Button></div><div className="platform-search-results">{pageLinks.length ? pageLinks.map(item=><a href={item.href} key={item.href}><span>{item.name}</span><Icon name="arrow"/></a>) : <p>Nenhuma página encontrada.</p>}</div></DialogContent></Dialog>
  </div>;
}
