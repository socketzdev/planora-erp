import { useEffect, useState } from 'react';
import './platform.css';

type Access = 'loading' | 'signed-out' | 'forbidden' | 'mfa-unavailable' | 'unavailable';
const sections = [
  ['Visão geral', '◫'], ['Empresas', '▦'], ['Implantações', '◇'],
  ['Planos e contratos', '▤'], ['Integrações', '◎'], ['Suporte', '◉'],
] as const;

function PlatformShell() {
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');
  async function signOut() {
    setSigningOut(true); setError('');
    try {
      const res = await fetch('/api/auth/sign-out', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (!res.ok) throw new Error('Não foi possível encerrar a sessão.');
      window.location.assign('/login');
    } catch { setError('Não foi possível sair. Tente novamente.'); setSigningOut(false); }
  }
  return <main className="platform-layout">
    <aside className="platform-sidebar" aria-label="Navegação da plataforma">
      <a className="platform-brand" href="/app"><span className="platform-mark">✳</span><span>planora<small>PLATAFORMA</small></span></a>
      <div className="platform-menu-label">ADMINISTRAÇÃO</div>
      <nav className="platform-nav" aria-label="Áreas da plataforma">{sections.map(([label, symbol], index) => index === 0 ? <span className="platform-nav-current" aria-current="page" key={label}><i aria-hidden="true">{symbol}</i>{label}</span> : <span className="platform-nav-disabled" aria-disabled="true" key={label}><i aria-hidden="true">{symbol}</i>{label}<small>Em breve</small></span>)}</nav>
      <div className="platform-side-bottom"><span className="platform-side-icon">✳</span><div><strong>Planora</strong><small>Console da plataforma</small></div></div>
    </aside>
    <div className="platform-content">
      <header className="platform-topbar"><div className="platform-breadcrumb">Plataforma <span>/</span> Visão geral</div><div className="platform-top-actions"><span className="platform-secure">● &nbsp; Área interna</span><button type="button" onClick={signOut} disabled={signingOut}>{signingOut ? 'Saindo…' : 'Sair'} <span aria-hidden="true">↗</span></button></div></header>
      <div className="platform-main">
        {error && <p className="platform-error" role="alert">{error}</p>}
        <div className="platform-intro"><div><p className="platform-eyebrow">PAINEL DA PLATAFORMA</p><h1>Uma visão mais clara<br/>do que está acontecendo.</h1><p>Acompanhe a operação do Planora em um só lugar.</p></div><span className="platform-version">CONSOLE ADMINISTRATIVO</span></div>
        <section className="platform-lock" aria-labelledby="platform-lock-title"><div className="platform-lock-icon" aria-hidden="true">⌁</div><div><span className="platform-lock-tag">ETAPA DE SEGURANÇA</span><h2 id="platform-lock-title">Falta ativar a verificação em duas etapas.</h2><p>O acesso do superadministrador ficará disponível após a implementação e validação do MFA. Por enquanto, nenhum dado administrativo é exibido.</p></div></section>
        <div className="platform-heading"><div><p className="platform-eyebrow">VISÃO GERAL</p><h2>A operação em perspectiva</h2></div><span>Dados indisponíveis</span></div>
        <section className="platform-metrics" aria-label="Indicadores da plataforma">{[['Empresas ativas','Total de empresas ativas'],['Implantações','Implantações em andamento'],['Integrações','Estado das conexões'],['Pendências','Itens que precisam de atenção']].map(([title, caption])=><article className="platform-metric" key={title}><div><span>{title}</span><span aria-hidden="true">↗</span></div><strong>—</strong><small>{caption}</small><p>Disponível após a configuração</p></article>)}</section>
        <div className="platform-grid"><section className="platform-card platform-card-large"><div className="platform-card-head"><div><p className="platform-eyebrow">ACOMPANHAMENTO</p><h2>Empresas e implantações</h2></div><span className="platform-card-badge">INDISPONÍVEL</span></div><div className="platform-empty"><span className="platform-empty-icon" aria-hidden="true">▦</span><h3>Um lugar para acompanhar cada etapa.</h3><p>Quando o provisionamento estiver implementado e seu acesso for validado, as empresas e suas pendências aparecerão aqui.</p></div></section><section className="platform-card"><div className="platform-card-head"><div><p className="platform-eyebrow">SAÚDE DA PLATAFORMA</p><h2>O que precisa de atenção</h2></div></div><div className="platform-status-list">{['Integrações','Filas e tarefas','Acessos e segurança'].map(label=><div key={label}><span><i/> {label}</span><small>Não configurado</small></div>)}</div><div className="platform-notice">A disponibilidade será informada quando os serviços estiverem conectados.</div></section></div>
        <footer className="platform-footer"><span>Planora · Console da plataforma</span><span>Acesso protegido · Em desenvolvimento</span></footer>
      </div>
    </div>
  </main>;
}

export default function PlatformDashboard() {
  const [access, setAccess] = useState<Access>('loading');
  const [signOutError, setSignOutError] = useState('');
  async function signOut() {
    try {
      const res = await fetch('/api/auth/sign-out', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (!res.ok) throw new Error('Falha ao sair');
      window.location.assign('/login');
    } catch { setSignOutError('Não foi possível sair. Tente novamente.'); }
  }
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/platform/overview', { credentials: 'include', signal: controller.signal }).then(async res => {
      if (res.status === 401) return setAccess('signed-out');
      if (res.status === 403) return setAccess('forbidden');
      if (res.status === 503) { const data: {code?: string} = await res.json(); return setAccess(data.code === 'MFA_NOT_AVAILABLE' ? 'mfa-unavailable' : 'unavailable'); }
      return setAccess('unavailable');
    }).catch(error => { if (error.name !== 'AbortError') setAccess('unavailable'); });
    return () => controller.abort();
  }, []);
  if (access === 'mfa-unavailable') return <PlatformShell/>;
  const title = access === 'loading' ? 'Verificando acesso…' : access === 'signed-out' ? 'Sua sessão não está ativa.' : access === 'forbidden' ? 'Esta área é restrita.' : 'Não foi possível verificar seu acesso.';
  const description = access === 'forbidden' ? 'O console da plataforma é exclusivo para administradores autorizados.' : access === 'unavailable' ? 'Tente novamente em alguns instantes.' : 'Entre com sua conta para continuar.';
  return <main className="auth-page single-page"><section className="auth-shell single-card"><a className="brand" href="/login"><span className="brand-mark">✳</span><span>planora</span></a><div className="single-content"><h1>{title}</h1><p className="description">{access !== 'loading' && description}</p>{access === 'forbidden' ? <button className="action" type="button" onClick={signOut}>Sair da conta</button> : access !== 'loading' && <a href="/login">Voltar ao login</a>}{signOutError && <p className="feedback error" role="alert">{signOutError}</p>}</div></section></main>;
}
