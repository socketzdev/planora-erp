import { useEffect, useRef, useState } from 'react';
import PlatformOverview from './PlatformOverview';
import PlatformCompanies from './PlatformCompanies';
import PlatformCompanyCreate from './PlatformCompanyCreate';
import type { CompanyDraftStore } from './PlatformCompanyCreate';
import PlatformCompanyDetails from './PlatformCompanyDetails';
import PlatformSessions from './PlatformSessions';
import { Icon, navigation } from './PlatformNavigation';

type Ecosystem = { id: string; name: string; description: string; segments: {name: string}[]; modules: {id: string; name: string}[] };
type PlatformRole = { id: string; name: string; recoveryOnly: boolean; permissions: {code: string; description: string}[] };

export default function PlatformShell({ permissions, viewerId, draftStore, onAccessChange }: {permissions: string[]; viewerId: string; draftStore:CompanyDraftStore; onAccessChange: () => void}) {
  const catalogAllowed = permissions.includes('platform.catalog.read');
  const overviewAllowed = permissions.includes('platform.overview.read');
  const securityAllowed = permissions.includes('platform.access.read');
  const sessionsAllowed = permissions.includes('platform.sessions.manage');
  const companiesAllowed = permissions.includes('platform.companies.read');
  const companyDetailsAllowed = permissions.includes('platform.companies.details.read');
  const companyCreateAllowed = permissions.includes('platform.companies.create');
  const companyEditAllowed = permissions.includes('platform.companies.edit');
  const companyOwnerAllowed = permissions.includes('platform.companies.owner');
  const catalogPage = window.location.pathname.replace(/\/$/, '') === '/app/ecossistemas';
  const securityPage = window.location.pathname.replace(/\/$/, '') === '/app/seguranca';
  const sessionsPage = window.location.pathname.replace(/\/$/, '') === '/app/sessoes';
  const companyCreatePage = window.location.pathname.replace(/\/$/, '') === '/app/empresas/nova';
  const companyDetail = /^\/app\/empresas\/([0-9a-f-]{36})\/([0-9a-f-]{36})$/i.exec(window.location.pathname.replace(/\/$/, ''));
  const companyOptionsAllowed = (companyCreatePage && companyCreateAllowed) || (Boolean(companyDetail) && companyEditAllowed);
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
  const mobileFirstGroup = useRef<HTMLButtonElement>(null);
  const [openGroups, setOpenGroups] = useState(() => new Set(['Visão geral', 'Clientes', ...(catalogPage || (!overviewAllowed && catalogAllowed) ? ['Comercial'] : []), ...(securityPage || sessionsPage || (!overviewAllowed && !catalogAllowed && securityAllowed) ? ['Administração'] : [])]));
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
  useEffect(() => { if (mobileOpen) (mobileFirstLink.current ?? mobileFirstGroup.current)?.focus(); }, [mobileOpen]);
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
  const pageLinks = [...(overviewAllowed ? [{name:'Dashboard',href:'/app'}] : []),...(companiesAllowed ? [{name:'Empresas',href:'/app/empresas'}] : []),...(companyCreateAllowed ? [{name:'Criar empresa',href:'/app/empresas/nova'}] : []),...(catalogAllowed ? [{name:'Produtos e módulos',href:'/app/ecossistemas'},...(catalog ?? []).map(item=>({name:item.name,href:`/app/ecossistemas?ecossistema=${encodeURIComponent(item.id)}`}))] : []),...(securityAllowed ? [{name:'Segurança e permissões',href:'/app/seguranca'}] : []),...(sessionsAllowed ? [{name:'Minhas sessões',href:'/app/sessoes'}] : [])].filter(item=>item.name.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR')));
  return <main className={`platform-layout${collapsed ? ' is-collapsed' : ''}`} data-theme={dark ? 'dark' : 'light'}>
    <aside id="platform-navigation" className={`platform-sidebar${mobileOpen ? ' is-open' : ''}`} aria-label="Navegação da plataforma">
      <div className="platform-sidebar-head"><a className="platform-brand" href="/app"><span className="platform-mark">✳</span><span className="platform-brand-copy">planora<small>SUPERADMIN</small></span></a><button className="platform-collapse" type="button" onClick={()=>setCollapsed(!collapsed)} aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}><Icon name="menu"/></button></div>
      <div className="platform-menu-label">ÁREAS DA PLATAFORMA</div>
      <nav className="platform-nav" aria-label="Áreas da plataforma">{navigation.map((group,index)=>{
        const opened = openGroups.has(group.label);
        return <section className="platform-nav-group" key={group.label}>
          <button ref={index === 0 ? mobileFirstGroup : undefined} className="platform-group-toggle" type="button" aria-expanded={opened} title={group.label} onClick={()=>setOpenGroups(previous=>{const next = new Set(previous); if (next.has(group.label)) next.delete(group.label); else next.add(group.label); return next;})}><Icon name={group.icon}/><span>{group.label}</span><i aria-hidden="true">{opened ? '−' : '+'}</i></button>
          {opened && <div className="platform-group-items">{group.items.map(item=>{
            const allowed = item.href === '/app' ? overviewAllowed : item.href === '/app/empresas' ? companiesAllowed : item.href === '/app/ecossistemas' ? catalogAllowed : item.href === '/app/seguranca' ? securityAllowed : item.href === '/app/sessoes' ? sessionsAllowed : false;
            const active = item.href === '/app' ? !catalogPage && !securityPage && !sessionsPage && !companiesPage : item.href === '/app/empresas' ? companiesPage : item.href === '/app/ecossistemas' ? catalogPage : item.href === '/app/seguranca' ? securityPage : item.href === '/app/sessoes' && sessionsPage;
            const first = (item.href === '/app' && overviewAllowed) || (item.href === '/app/empresas' && !overviewAllowed && companiesAllowed) || (item.href === '/app/ecossistemas' && !overviewAllowed && !companiesAllowed && catalogAllowed) || (item.href === '/app/seguranca' && !overviewAllowed && !companiesAllowed && !catalogAllowed && securityAllowed);
            return item.href && allowed ? <a ref={first ? mobileFirstLink : undefined} key={item.label} href={item.href} title={item.label} aria-current={active ? 'page' : undefined} className={active ? 'platform-nav-current' : 'platform-nav-link'}><Icon name={item.icon}/><span>{item.label}</span></a> : <span key={item.label} className="platform-nav-disabled" aria-disabled="true" title={`${item.label}: ${item.href ? 'sem permissão' : 'em desenvolvimento'}`}><Icon name={item.icon}/><span>{item.label}</span><small>{item.href ? 'Sem acesso' : 'Em breve'}</small></span>;
          })}</div>}
        </section>;
      })}</nav>
      <div className="platform-side-bottom"><span className="platform-side-icon"><Icon name="shield"/></span><div><strong>Área interna</strong><small>Acesso protegido</small></div></div>
    </aside>
    <div className="platform-content"><header className="platform-topbar"><div className="platform-top-left"><button className="platform-mobile-menu" type="button" onClick={()=>setMobileOpen(!mobileOpen)} aria-label={mobileOpen ? 'Fechar menu' : 'Abrir menu'} aria-expanded={mobileOpen} aria-controls="platform-navigation"><Icon name="menu"/></button><div className="platform-breadcrumb">Plataforma <span>/</span> {companyCreatePage ? 'Empresas / Criar empresa' : companyDetail ? 'Empresas / Detalhes' : companiesPage ? 'Empresas' : catalogPage ? 'Produtos e módulos' : securityPage ? 'Segurança' : sessionsPage ? 'Minhas sessões' : 'Dashboard'}</div></div><div className="platform-top-actions"><button className="platform-search-trigger" type="button" onClick={openSearch} aria-label="Buscar páginas"><Icon name="search"/><span>Buscar páginas</span><kbd>⌘ K</kbd></button><button className="platform-icon-button" type="button" onClick={toggleTheme} aria-label={dark ? 'Ativar tema claro' : 'Ativar tema escuro'}><Icon name={dark ? 'sun' : 'moon'}/></button><div className="platform-account" ref={accountRoot}><button ref={accountTrigger} className="platform-icon-button platform-account-trigger" type="button" aria-haspopup="menu" aria-expanded={accountOpen} aria-controls="platform-account-menu" aria-label={accountOpen ? 'Fechar menu da conta' : 'Abrir menu da conta'} onClick={()=>setAccountOpen(open=>!open)}><Icon name="person"/></button>{accountOpen && <div id="platform-account-menu" className="platform-account-menu" role="menu" aria-label="Conta da plataforma" ref={accountMenu}><div className="platform-account-head" role="none"><span className="platform-account-avatar" aria-hidden="true"><Icon name="person"/></span><span><strong>Conta da plataforma</strong><small>Sessão verificada</small></span></div><div className="platform-account-separator" role="separator"/>{sessionsAllowed && <a className="platform-account-item" href="/app/sessoes" role="menuitem"><Icon name="monitor"/>Minhas sessões</a>}<button className="platform-account-item" type="button" role="menuitem" onClick={()=>{setAccountOpen(false);void signOut();}}><Icon name="logout"/>Sair da conta</button></div>}</div><button className="platform-signout" type="button" onClick={signOut} disabled={signingOut} aria-label={signingOut ? 'Saindo' : 'Sair da conta'}><Icon name="logout"/><span>{signingOut ? 'Saindo…' : 'Sair'}</span></button></div></header>
      <div className="platform-main">{error && <p className="platform-error" role="alert">{error}</p>}
        {sessionsPage ? sessionsAllowed ? <PlatformSessions viewerId={viewerId} onAccessChange={onAccessChange}/> : <div className="platform-empty-state" role="status">Seu perfil não tem permissão para gerenciar sessões.</div> : companyCreatePage ? companyCreateAllowed ? <PlatformCompanyCreate viewerId={viewerId} draftStore={draftStore} catalog={catalog} catalogAllowed={formCatalogAllowed} catalogError={catalogError} reloadCatalog={()=>void loadCatalog()} onAccessChange={onAccessChange} directoryAllowed={companiesAllowed}/> : <div className="platform-empty-state" role="status">Seu perfil não tem permissão para cadastrar empresas.</div> : companyDetail ? companyDetailsAllowed ? <PlatformCompanyDetails viewerId={viewerId} draftStore={draftStore} tenantId={companyDetail[1]} companyId={companyDetail[2]} canEdit={companyEditAllowed} canOwner={companyOwnerAllowed} catalog={catalog} catalogAllowed={formCatalogAllowed} catalogError={catalogError} reloadCatalog={()=>void loadCatalog()} onAccessChange={onAccessChange}/> : <div className="platform-empty-state" role="status">Seu perfil não tem permissão para consultar empresas.</div> : companiesPage ? companiesAllowed ? <PlatformCompanies onAccessChange={onAccessChange} canCreate={companyCreateAllowed} canViewDetails={companyDetailsAllowed}/> : <div className="platform-empty-state" role="status">Seu perfil não tem permissão para consultar empresas.</div> : securityPage ? !securityAllowed ? <div className="platform-empty-state" role="status">Seu perfil não tem permissão para consultar papéis e permissões.</div> : <><div className="platform-intro"><div><p className="platform-eyebrow">SEGURANÇA DA PLATAFORMA</p><h1>Papéis e permissões</h1><p>Veja os acessos internos definidos para a equipe Planora.</p></div><span className="platform-version">CONSULTA DE ACESSO</span></div>
          <section className="platform-lock"><div className="platform-lock-icon"><Icon name="shield"/></div><div><span className="platform-lock-tag">ACESSOS INTERNOS</span><h2>Clareza sobre cada papel.</h2><p>Estas são as permissões cadastradas para o console. A criação e a alteração de acessos ainda não estão disponíveis aqui.</p></div></section>
          <div className="platform-catalog-tools"><div><h2>Perfis cadastrados</h2><p>{rolesUpdatedAt ? `Atualizado às ${rolesUpdatedAt.toLocaleTimeString('pt-BR')}` : 'Consulte os acessos disponíveis.'}</p></div><button className="platform-security-refresh" type="button" onClick={()=>void loadRoles()} disabled={rolesLoading}>{rolesLoading ? 'Atualizando…' : 'Atualizar'}</button></div>
          {rolesError ? <div className="platform-empty-state" role="alert">Não foi possível carregar os papéis. <button onClick={()=>void loadRoles()}>Tentar novamente</button></div> : roles === null ? <div className="platform-empty-state" role="status">Carregando papéis…</div> : roles.length === 0 ? <div className="platform-empty-state">Nenhum papel cadastrado.</div> : <div className="platform-ecosystem-list">{roles.map(role=><article className="platform-ecosystem-card" key={role.id}><div className="ecosystem-symbol symbol-food"><Icon name="shield"/></div><div className="ecosystem-content"><div className="ecosystem-card-title"><div><span className="platform-eyebrow">PAPEL INTERNO</span><h3>{role.name}</h3><p>{role.recoveryOnly ? 'Reservado para recuperação; sem acesso cotidiano.' : 'Acesso definido pelas permissões abaixo.'}</p></div><span className="platform-pill">{role.recoveryOnly ? 'Recuperação' : 'Interno'}</span></div><div className="ecosystem-segments"><span>PERMISSÕES CADASTRADAS</span><div>{role.permissions.length ? role.permissions.map(permission=><span className="segment-tag" key={permission.code} title={permission.code}>{permission.description}</span>) : <span className="segment-tag">Nenhuma permissão cadastrada</span>}</div></div></div></article>)}</div>}
          <p className="platform-caption">A concessão de papéis e a revisão de operadores serão disponibilizadas após a implementação do fluxo auditável.</p>
        </> : !catalogPage && !overviewAllowed ? <div className="platform-empty-state" role="status">Seu perfil não tem permissão para acessar a visão geral. {companiesAllowed && <a href="/app/empresas">Abrir empresas</a>} {catalogAllowed && <a href="/app/ecossistemas">Abrir ecossistemas</a>} {securityAllowed && <a href="/app/seguranca">Abrir segurança</a>}</div> : catalogPage && !catalogAllowed ? <div className="platform-empty-state" role="status">Seu perfil não tem permissão para acessar o catálogo.</div> : catalogPage ? <><div className="platform-intro"><div><p className="platform-eyebrow">CATÁLOGO DA PLATAFORMA</p><h1>Ecossistemas</h1><p>Um núcleo compartilhado, preparado para diferentes formas de operar.</p></div><span className="platform-version">CATÁLOGO INICIAL</span></div>
          <div className="platform-catalog-tools"><div><h2>Explore os segmentos</h2><p>Os ecossistemas abaixo estão cadastrados como referência para a construção do produto.</p></div><label className="platform-filter"><Icon name="search"/><span className="sr-only">Buscar ecossistema, segmento ou módulo</span><input value={filter} onChange={event=>setFilter(event.target.value)} placeholder="Buscar no catálogo"/></label></div>
          {selected && <a className="platform-back" href="/app/ecossistemas">← Ver todos os ecossistemas</a>}
          {catalogError ? <div className="platform-empty-state" role="alert">Não foi possível carregar o catálogo. <button onClick={()=>void loadCatalog()}>Tentar novamente</button></div> : catalog === null ? <div className="platform-empty-state" role="status">Carregando ecossistemas…</div> : visibleCatalog.length === 0 ? <div className="platform-empty-state">Nenhum segmento encontrado para essa busca.</div> : <div className="platform-ecosystem-list">{visibleCatalog.map(item=><article className="platform-ecosystem-card" key={item.id}><div className={`ecosystem-symbol symbol-${item.id}`} aria-hidden="true">{item.name.split(' ').at(-1)?.slice(0,1)}</div><div className="ecosystem-content"><div className="ecosystem-card-title"><div><span className="platform-eyebrow">ECOSSISTEMA</span><h3>{item.name}</h3><p>{item.description}</p></div><span className="platform-pill">Planejado</span></div><div className="ecosystem-segments"><span>SEGMENTOS</span><div>{item.segments.map(segment=><span className="segment-tag" key={segment.name}>{segment.name}</span>)}</div></div><details className="ecosystem-modules" open={Boolean(query && item.modules.some(module=>module.name.toLocaleLowerCase('pt-BR').includes(query)))}><summary>Módulos planejados <span>{item.modules.length}</span></summary><div>{item.modules.map(module=><span className="segment-tag" key={module.id}>{module.name}</span>)}</div></details></div></article>)}</div>}
          <p className="platform-caption">Catálogo inicial da especificação. Os módulos e operações de cada ecossistema serão disponibilizados nas próximas etapas.</p>
        </> : <PlatformOverview catalog={catalog} catalogAllowed={catalogAllowed} catalogError={catalogError} reloadCatalog={()=>void loadCatalog()} securityAllowed={securityAllowed} companiesAllowed={companiesAllowed} onAccessChange={onAccessChange} companyCreateAllowed={companyCreateAllowed}/>}
        <footer className="platform-footer"><span>Planora · Console da plataforma</span><span>Acesso protegido · Em desenvolvimento</span></footer>
      </div></div>
    {searchOpen && <div className="platform-search-overlay" onClick={()=>setSearchOpen(false)}><section ref={searchDialog} role="dialog" aria-modal="true" aria-labelledby="search-title" className="platform-search-dialog" onClick={event=>event.stopPropagation()}><div className="platform-search-head"><Icon name="search"/><label htmlFor="platform-search" id="search-title" className="sr-only">Buscar páginas do console</label><input id="platform-search" autoFocus placeholder="Buscar páginas do console…" value={search} onChange={event=>setSearch(event.target.value)}/><button type="button" onClick={()=>setSearchOpen(false)} aria-label="Fechar busca">Esc</button></div><div className="platform-search-results">{pageLinks.length ? pageLinks.map(item=><a href={item.href} key={item.href}><span>{item.name}</span><Icon name="arrow"/></a>) : <p>Nenhuma página encontrada.</p>}</div></section></div>}
  </main>;
}
