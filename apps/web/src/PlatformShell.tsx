import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { X } from '@phosphor-icons/react';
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
  const [aiOpen,setAiOpen]=useState(aiPage&&companiesAllowed);
  const [aiInitialized,setAiInitialized]=useState(aiPage&&companiesAllowed);
  const aiDialogRef=useRef<HTMLElement>(null);
  function openAgent(){setAiInitialized(true);setAiOpen(true);}
  function closeAgent(){
    setAiOpen(false);
    if(window.location.pathname.replace(/\/$/,'')==='/app/ai'){
      window.history.replaceState(window.history.state,'','/app'+window.location.search+window.location.hash);
    }
  }
  useEffect(()=>{
    if(!aiOpen)return;
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const oldOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    const frame=window.requestAnimationFrame(()=>aiDialogRef.current?.focus());
    const onKey=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();closeAgent();return;}
      if(event.key!=='Tab')return;
      const controls=Array.from(aiDialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]),textarea:not([disabled]),select:not([disabled]),input:not([disabled]),a[href],[tabindex="0"]')??[]).filter(node=>node.getClientRects().length>0);
      if(!controls.length){event.preventDefault();aiDialogRef.current?.focus();return;}
      const first=controls[0],last=controls[controls.length-1];
      if(event.shiftKey&&(document.activeElement===first||document.activeElement===aiDialogRef.current)){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    };
    window.addEventListener('keydown',onKey);
    return()=>{window.cancelAnimationFrame(frame);window.removeEventListener('keydown',onKey);document.body.style.overflow=oldOverflow;previous?.focus();};
  },[aiOpen]);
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
  const mobileSidebar = useRef<HTMLElement>(null);
  const mobileMenuButton = useRef<HTMLButtonElement>(null);
  const wasMobileOpen = useRef(false);
  const mobileFirstGroup = useRef<HTMLButtonElement>(null);
  const [openGroups, setOpenGroups] = useState(() => new Set(['Visão geral', 'Clientes', ...(catalogPage || plansPage || contractsPage || (!overviewAllowed && catalogAllowed) ? ['Comercial'] : []), ...(securityPage || sessionsPage || (!overviewAllowed && !catalogAllowed && securityAllowed) ? ['Administração'] : []),...((operationsPage||aiPage)?['Operações']:[])]));
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const searchDialog = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  function openSearch() { previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; setSearchOpen(true); }
  const [filter, setFilter] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRoot = useRef<HTMLDivElement>(null);
  const accountTrigger = useRef<HTMLButtonElement>(null);
  const accountMenu = useRef<HTMLDivElement>(null);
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
  useEffect(() => {
    if (mobileOpen) (mobileFirstLink.current ?? mobileFirstGroup.current)?.focus();
    else if (wasMobileOpen.current) mobileMenuButton.current?.focus();
    wasMobileOpen.current = mobileOpen;
  }, [mobileOpen]);
  useEffect(() => {
    if (!mobileOpen) return;
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMobileOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const controls = Array.from(mobileSidebar.current?.querySelectorAll<HTMLElement>('a[href],button:not(:disabled)') ?? [])
        .filter(item => item.getClientRects().length > 0);
      if (!controls.length) return;
      if (event.shiftKey && document.activeElement === controls[0]) {
        event.preventDefault(); controls[controls.length - 1].focus();
      } else if (!event.shiftKey && document.activeElement === controls[controls.length - 1]) {
        event.preventDefault(); controls[0].focus();
      }
    };
    document.addEventListener('keydown', handle);
    return () => document.removeEventListener('keydown', handle);
  }, [mobileOpen]);
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); openSearch(); }
      if (event.key === 'Escape') setSearchOpen(false);
    };
    window.addEventListener('keydown', handleKey); return () => window.removeEventListener('keydown', handleKey);
  }, []);
  useEffect(() => {
    if (!searchOpen) return;
    const handleTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !searchDialog.current) return;
      const items = Array.from(searchDialog.current.querySelectorAll<HTMLElement>('input:not([disabled]),button:not([disabled]),a[href]'));
      if (!items.length) return;
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items[items.length - 1].focus(); }
      else if (!event.shiftKey && document.activeElement === items[items.length - 1]) { event.preventDefault(); items[0].focus(); }
    };
    document.addEventListener('keydown', handleTab);
    return () => { document.removeEventListener('keydown', handleTab); previousFocus.current?.focus(); };
  }, [searchOpen]);
  useEffect(() => {
    if (!accountOpen) return;
    accountMenu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [accountOpen]);
  useEffect(() => {
    if (!accountOpen) return;
    const handlePointer = (event: PointerEvent) => { if (!accountRoot.current?.contains(event.target as Node)) setAccountOpen(false); };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setAccountOpen(false);
      accountTrigger.current?.focus();
    };
    document.addEventListener('pointerdown', handlePointer);
    document.addEventListener('keydown', handleEscape);
    return () => { document.removeEventListener('pointerdown', handlePointer); document.removeEventListener('keydown', handleEscape); };
  }, [accountOpen]);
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
  const pageLinks = [...(overviewAllowed ? [{name:'Dashboard',href:'/app'}] : []),...(companiesAllowed ? [{name:'Empresas',href:'/app/empresas'}] : []),...(companyCreateAllowed ? [{name:'Criar empresa',href:'/app/empresas/nova'}] : []),...(catalogAllowed ? [{name:'Produtos e módulos',href:'/app/ecossistemas'},...(catalog ?? []).map(item=>({name:item.name,href:`/app/ecossistemas?ecossistema=${encodeURIComponent(item.id)}`}))] : []),...(securityAllowed ? [{name:'Segurança e permissões',href:'/app/seguranca'}] : []),...(sessionsAllowed ? [{name:'Minhas sessões',href:'/app/sessoes'}] : []),...(companiesAllowed ? [{name:'Centro de operações',href:'/app/operacoes'}] : []),...(plansAllowed ? [{name:'Planos comerciais',href:'/app/planos'},{name:'Assinaturas e contratos',href:'/app/assinaturas'}] : [])].filter(item=>item.name.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR')));
  return <div className={`platform-layout${collapsed ? ' is-collapsed' : ''}`} data-theme={dark ? 'dark' : 'light'}>
    <a className="planora-skip-link" href="#platform-content-main">Ir para o conteúdo principal</a>
    <aside ref={mobileSidebar} id="platform-navigation" className={`platform-sidebar${mobileOpen ? ' is-open' : ''}`} aria-label="Navegação da plataforma">
      <div className="platform-sidebar-head"><a className="platform-brand" href="/app"><span className="platform-mark">✳</span><span className="platform-brand-copy">planora<small>SUPERADMIN</small></span></a><button className="platform-collapse" type="button" onClick={()=>setCollapsed(!collapsed)} aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}><Icon name="menu"/></button></div>
      <div className="platform-workspace-card"><span className="platform-workspace-symbol"><Icon name="shield"/></span><span><strong>Superadmin</strong><small>Controle da plataforma</small></span></div><div className="platform-menu-label">ÁREAS DA PLATAFORMA</div>
      <nav className="platform-nav" aria-label="Áreas da plataforma">{navigation.map((group,index)=>{
        const opened = openGroups.has(group.label);
        return <section className="platform-nav-group" key={group.label}>
          <button ref={index === 0 ? mobileFirstGroup : undefined} className="platform-group-toggle" type="button" aria-expanded={opened} title={group.label} onClick={()=>setOpenGroups(previous=>{const next = new Set(previous); if (next.has(group.label)) next.delete(group.label); else next.add(group.label); return next;})}><Icon name={group.icon}/><span>{group.label}</span><i aria-hidden="true">{opened ? '−' : '+'}</i></button>
          {opened && <div className="platform-group-items">{group.items.map(item=>{
            const allowed = item.href === '/app' ? overviewAllowed : item.href === '/app/empresas' ? companiesAllowed : item.href === '/app/ecossistemas' ? catalogAllowed : item.href === '/app/seguranca' ? securityAllowed : item.href === '/app/sessoes' ? sessionsAllowed : item.href === '/app/operacoes' ? companiesAllowed : item.href === '/app/ai' ? companiesAllowed : item.href === '/app/planos' ? plansAllowed : item.href === '/app/assinaturas' ? plansAllowed : false;
            const active = item.href === '/app' ? !catalogPage && !securityPage && !sessionsPage && !companiesPage && !operationsPage && !aiPage && !plansPage && !contractsPage : item.href === '/app/empresas' ? companiesPage : item.href === '/app/ecossistemas' ? catalogPage : item.href === '/app/seguranca' ? securityPage : item.href === '/app/operacoes' ? operationsPage : item.href === '/app/ai' ? aiPage : item.href === '/app/planos' ? plansPage : item.href === '/app/assinaturas' ? contractsPage : item.href === '/app/sessoes' && sessionsPage;
            const first = (item.href === '/app' && overviewAllowed) || (item.href === '/app/empresas' && !overviewAllowed && companiesAllowed) || (item.href === '/app/ecossistemas' && !overviewAllowed && !companiesAllowed && catalogAllowed) || (item.href === '/app/planos' && !overviewAllowed && !companiesAllowed && !catalogAllowed && plansAllowed) || (item.href === '/app/seguranca' && !overviewAllowed && !companiesAllowed && !catalogAllowed && !plansAllowed && securityAllowed);
            return item.href && allowed ? <a ref={first ? mobileFirstLink : undefined} key={item.label} href={item.href} title={item.label} aria-current={active ? 'page' : undefined} className={active ? 'platform-nav-current' : 'platform-nav-link'}><Icon name={item.icon}/><span>{item.label}</span></a> : <span key={item.label} className="platform-nav-disabled" aria-disabled="true" title={`${item.label}: ${item.href ? 'sem permissão' : 'em desenvolvimento'}`}><Icon name={item.icon}/><span>{item.label}</span><small>{item.href ? 'Sem acesso' : 'Em breve'}</small></span>;
          })}</div>}
        </section>;
      })}</nav>
      <div className="platform-side-bottom"><span className="platform-side-icon"><Icon name="shield"/></span><div><strong>Área interna</strong><small>Acesso protegido</small></div></div>
    </aside>
    {mobileOpen && <button type="button" className="platform-mobile-scrim" aria-label="Fechar navegação" onClick={()=>setMobileOpen(false)}/>}
    <div className="platform-content" inert={mobileOpen ? true : undefined}><header className="platform-topbar"><div className="platform-top-left"><button ref={mobileMenuButton} className="platform-mobile-menu" type="button" onClick={()=>setMobileOpen(!mobileOpen)} aria-label={mobileOpen ? 'Fechar menu' : 'Abrir menu'} aria-expanded={mobileOpen} aria-controls="platform-navigation"><Icon name="menu"/></button><div className="platform-breadcrumb">Plataforma <span>/</span> {companyCreatePage ? 'Empresas / Criar empresa' : companyDetail ? 'Empresas / Detalhes' : companiesPage ? 'Empresas' : catalogPage ? 'Produtos e módulos' : securityPage ? 'Segurança' : sessionsPage ? 'Minhas sessões' : totpPage ? 'Autenticador' : operationsPage ? 'Centro de operações' : aiPage ? 'Planora AI' : plansPage ? 'Planos comerciais' : contractsPage ? 'Assinaturas e contratos' : 'Dashboard'}</div></div><div className="platform-top-actions"><button className="platform-search-trigger" type="button" onClick={openSearch} aria-label="Buscar páginas"><Icon name="search"/><span>Buscar páginas</span><kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd></button>{companiesAllowed&&<button className="platform-icon-button platform-agent-trigger" type="button" onClick={openAgent} aria-label="Abrir Planora AI" title="Planora AI" aria-haspopup="dialog" aria-expanded={aiOpen} aria-controls="platform-agent-dialog"><Icon name="sparkle"/></button>}<button className="platform-icon-button" type="button" onClick={toggleTheme} aria-label={dark ? 'Ativar tema claro' : 'Ativar tema escuro'}><Icon name={dark ? 'sun' : 'moon'}/></button><div className="platform-account" ref={accountRoot}><button ref={accountTrigger} className="platform-icon-button platform-account-trigger" type="button" aria-haspopup="menu" aria-expanded={accountOpen} aria-controls="platform-account-menu" aria-label={accountOpen ? 'Fechar menu da conta' : 'Abrir menu da conta'} onClick={()=>setAccountOpen(open=>!open)}><Icon name="person"/></button>{accountOpen && <div id="platform-account-menu" className="platform-account-menu" role="menu" aria-label="Conta da plataforma" ref={accountMenu}><div className="platform-account-head" role="none"><span className="platform-account-avatar" aria-hidden="true"><Icon name="person"/></span><span><strong>Conta da plataforma</strong><small>{mfaLimited?'Consulta temporária':'Sessão verificada'}</small></span></div><div className="platform-account-separator" role="separator"/><a className="platform-account-item" href="/configurar-celular" role="menuitem"><Icon name="shield"/>Segurança e celular</a>{mfaLimited&&<a className="platform-account-item" role="menuitem" href="/app/autenticador"><Icon name="shield"/>Ativar autenticador</a>}{sessionsAllowed && <a className="platform-account-item" href="/app/sessoes" role="menuitem"><Icon name="monitor"/>Minhas sessões</a>}<button className="platform-account-item" type="button" role="menuitem" onClick={()=>{setAccountOpen(false);void signOut();}}><Icon name="logout"/>Sair da conta</button></div>}</div><button className="platform-signout" type="button" onClick={signOut} disabled={signingOut} aria-label={signingOut ? 'Saindo' : 'Sair da conta'}><Icon name="logout"/><span>{signingOut ? 'Saindo…' : 'Sair'}</span></button></div></header>
      <main id="platform-content-main" tabIndex={-1} className="platform-main">
       {error && <p className="platform-error" role="alert">{error}</p>}
       {mfaLimited&&<div className="platform-mfa-limited" role="status"><div><strong>Autenticador não ativado</strong><p>Você está no modo de consulta por até 1 hora. Para cadastrar empresas, alterar dados ou gerenciar sessões, ative a verificação em duas etapas.</p></div><a href="/app/autenticador">Configurar agora</a></div>}
        <Suspense fallback={<div className="platform-empty-state" role="status">Carregando módulo autorizado…</div>}>
        {totpPage ? <section className="platform-totp-page">
          <p className="platform-eyebrow">SEGURANÇA DA CONTA</p>
          <h1>Aplicativo autenticador</h1>
          {mfaLimited?<><p>Ative a proteção quando estiver pronto. Você poderá escanear o QR Code ou copiar a chave manual.</p><PlatformTotpSetup onConfigured={onAccessChange}/></>
            :<p role="status">Seu autenticador está configurado. A verificação continuará sendo exigida ao entrar no Superadmin.</p>}
        </section> : contractsPage ? plansAllowed ? <PlatformContracts viewerId={viewerId} canManage={plansManageAllowed} onAccessChange={onAccessChange}/> : <div className="platform-empty-state" role="status">Seu perfil não tem acesso aos contratos comerciais.</div> : plansPage ? plansAllowed ? <PlatformPlans viewerId={viewerId} canManage={plansManageAllowed} onAccessChange={onAccessChange}/> : <div className="platform-empty-state" role="status">Seu perfil não tem acesso aos planos comerciais.</div> : aiPage ? overviewAllowed ? <PlatformOverview catalog={catalog} catalogAllowed={catalogAllowed} catalogError={catalogError} reloadCatalog={()=>void loadCatalog()} securityAllowed={securityAllowed} companiesAllowed={companiesAllowed} onAccessChange={onAccessChange} companyCreateAllowed={companyCreateAllowed} onCreate={()=>setQuickCreateOpen(true)} refreshKey={companyRefreshKey}/> : <div className="platform-empty-state" role="status">O Planora AI agora abre pelo botão de estrela na barra superior.</div> : operationsPage ? companiesAllowed ? <PlatformOperations viewerId={viewerId} onAccessChange={onAccessChange} canViewDetails={companyDetailsAllowed} canRetry={companyEditAllowed}/> : <div className="platform-empty-state" role="status">Seu perfil não tem acesso ao centro de operações.</div> : sessionsPage ? sessionsAllowed ? <PlatformSessions viewerId={viewerId} onAccessChange={onAccessChange}/> : <div className="platform-empty-state" role="status">Seu perfil não tem permissão para gerenciar sessões.</div> : companyCreatePage ? companyCreateAllowed ? <PlatformCompanyCreate viewerId={viewerId} draftStore={draftStore} catalog={catalog} catalogAllowed={formCatalogAllowed} catalogError={catalogError} reloadCatalog={()=>void loadCatalog()} onAccessChange={onAccessChange} directoryAllowed={companiesAllowed}/> : <div className="platform-empty-state" role="status">Seu perfil não tem permissão para cadastrar empresas.</div> : companyDetail ? companyDetailsAllowed ? <PlatformCompanyDetails viewerId={viewerId} draftStore={draftStore} tenantId={companyDetail[1]} companyId={companyDetail[2]} canEdit={companyEditAllowed} canActivate={companyActivateAllowed} canOwner={companyOwnerAllowed} catalog={catalog} catalogAllowed={formCatalogAllowed} catalogError={catalogError} reloadCatalog={()=>void loadCatalog()} onAccessChange={onAccessChange}/> : <div className="platform-empty-state" role="status">Seu perfil não tem permissão para consultar empresas.</div> : companiesPage ? companiesAllowed ? <PlatformCompanies onAccessChange={onAccessChange} canCreate={companyCreateAllowed} canViewDetails={companyDetailsAllowed} onCreate={()=>setQuickCreateOpen(true)} refreshKey={companyRefreshKey}/> : <div className="platform-empty-state" role="status">Seu perfil não tem permissão para consultar empresas.</div> : securityPage ? !securityAllowed ? <div className="platform-empty-state" role="status">Seu perfil não tem permissão para consultar papéis e permissões.</div> : <PlatformSecurityPage roles={roles} rolesError={rolesError} rolesLoading={rolesLoading} rolesUpdatedAt={rolesUpdatedAt} onReload={()=>void loadRoles()}/> : !catalogPage && !overviewAllowed ? <div className="platform-empty-state" role="status">Seu perfil não tem permissão para acessar a visão geral. {companiesAllowed && <a href="/app/empresas">Abrir empresas</a>} {catalogAllowed && <a href="/app/ecossistemas">Abrir ecossistemas</a>} {securityAllowed && <a href="/app/seguranca">Abrir segurança</a>} {companiesAllowed && <a href="/app/operacoes">Abrir operações</a>} {plansAllowed && <a href="/app/planos">Abrir planos</a>} {plansAllowed && <a href="/app/assinaturas">Abrir contratos</a>}</div> : catalogPage && !catalogAllowed ? <div className="platform-empty-state" role="status">Seu perfil não tem permissão para acessar o catálogo.</div> : catalogPage ? <PlatformCatalogPage selected={selected} catalogError={catalogError} catalog={catalog} visibleCatalog={visibleCatalog} filter={filter} query={query} onFilterChange={setFilter} onReload={()=>void loadCatalog()}/> : <PlatformOverview catalog={catalog} catalogAllowed={catalogAllowed} catalogError={catalogError} reloadCatalog={()=>void loadCatalog()} securityAllowed={securityAllowed} companiesAllowed={companiesAllowed} onAccessChange={onAccessChange} companyCreateAllowed={companyCreateAllowed} onCreate={()=>setQuickCreateOpen(true)} refreshKey={companyRefreshKey}/>}
        </Suspense>
        <footer className="platform-footer"><span>Planora · Console da plataforma</span><span>Acesso protegido · Em desenvolvimento</span></footer>
      </main></div>
    {aiInitialized&&companiesAllowed&&<div className={`fd-agent-layer${aiOpen?' is-open':''}`} aria-hidden={!aiOpen}>
      {aiOpen&&<button type="button" className="fd-agent-scrim" onClick={closeAgent} tabIndex={-1} aria-label="Fechar Planora AI"/>}
      <section id="platform-agent-dialog" className="fd-agent-dialog" ref={aiDialogRef} role="dialog" aria-modal={aiOpen} aria-label="Planora AI Superadmin" tabIndex={-1} inert={!aiOpen?true:undefined}>
        <header className="fd-agent-dialog-head"><span className="fd-agent-dialog-brand"><Icon name="sparkle"/> Planora AI</span><button type="button" className="fd-agent-dialog-close" aria-label="Fechar Planora AI" onClick={closeAgent}><X size={19}/></button></header>
        <Suspense fallback={<div className="fd-agent-loading" role="status">Carregando o agente…</div>}><PlatformAIPage onAccessChange={onAccessChange} compact/></Suspense>
      </section>
    </div>}
    {quickCreateOpen && companyCreateAllowed && <Suspense fallback={<div className="company-quick-loading" role="status">Preparando cadastro…</div>}>
      <PlatformCompanyCreate key="food-quick-create" quick viewerId={viewerId} draftStore={draftStore}
        catalog={catalog} catalogAllowed={formCatalogAllowed} catalogError={catalogError}
        reloadCatalog={()=>void loadCatalog()} onAccessChange={onAccessChange} directoryAllowed={companyDetailsAllowed}
        onCreated={()=>setCompanyRefreshKey(previous=>previous+1)}
        onClose={()=>setQuickCreateOpen(false)}/>
    </Suspense>}
    {searchOpen && <div className="platform-search-overlay" onClick={()=>setSearchOpen(false)}><section ref={searchDialog} role="dialog" aria-modal="true" aria-labelledby="search-title" className="platform-search-dialog" onClick={event=>event.stopPropagation()}><div className="platform-search-head"><Icon name="search"/><label htmlFor="platform-search" id="search-title" className="sr-only">Buscar páginas do console</label><input id="platform-search" autoFocus placeholder="Buscar páginas do console…" value={search} onChange={event=>setSearch(event.target.value)}/><button type="button" onClick={()=>setSearchOpen(false)} aria-label="Fechar busca">Esc</button></div><div className="platform-search-results">{pageLinks.length ? pageLinks.map(item=><a href={item.href} key={item.href}><span>{item.name}</span><Icon name="arrow"/></a>) : <p>Nenhuma página encontrada.</p>}</div></section></div>}
  </div>;
}
