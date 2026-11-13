import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import './platform.css';
const PlatformShell = lazy(() => import('./PlatformShell'));
import type { CompanyDraftStore } from './PlatformCompanyCreate';

type Access = 'loading' | 'signed-out' | 'forbidden' | 'customer' | 'mfa-unavailable' | 'setup' | 'verify' | 'ready' | 'unavailable';
async function post(path: string, body: object): Promise<Response> {
  return fetch(path, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

function MfaGate({ mode, onVerified, onSignOut, signOutError }: { mode: 'setup' | 'verify'; onVerified: () => void; onSignOut: () => void; signOutError: string }) {
  const [password, setPassword] = useState('');
  const [uri, setUri] = useState('');
  const [code, setCode] = useState('');
  const [configured, setConfigured] = useState(mode === 'verify');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  let key = '';
  if (uri) {
    try { const parsed = new URL(uri); if (parsed.protocol === 'otpauth:' && parsed.hostname === 'totp') key = parsed.searchParams.get('secret') ?? ''; } catch { /* Invalid setup data is handled on submission. */ }
  }
  async function beginSetup(event: FormEvent) {
    event.preventDefault(); setError(''); setLoading(true);
    try {
      let response = await post('/api/auth/two-factor/enable', { password, method: 'totp' });
      if (response.status === 409) response = await post('/api/auth/two-factor/get-totp-uri', { password });
      if (!response.ok) throw new Error(response.status === 429 ? 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' : response.status === 409 ? 'Uma configuração já está em andamento. Tente novamente.' : 'Não foi possível iniciar a configuração. Verifique sua senha.');
      const data: { totpURI?: string } = await response.json();
      const parsed = new URL(data.totpURI ?? '');
      if (parsed.protocol !== 'otpauth:' || parsed.hostname !== 'totp' || !/^[A-Z2-7]+=*$/i.test(parsed.searchParams.get('secret') ?? '')) throw new Error('Não foi possível iniciar a configuração. Tente novamente.');
      setUri(parsed.href); setPassword('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível iniciar a configuração.'); }
    finally { setLoading(false); }
  }
  async function verify(event: FormEvent) {
    event.preventDefault(); setError(''); setLoading(true);
    try {
      if (!configured) {
        const activated = await post('/api/auth/two-factor/verify-totp', { code, trustDevice: false });
        if (!activated.ok) throw new Error(activated.status === 429 ? 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' : 'Código inválido. Confira o aplicativo e tente novamente.');
        setConfigured(true); setUri('');
      }
      const response = await post('/api/platform/verify-mfa', { code });
      if (!response.ok) throw new Error(response.status === 429 ? 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' : 'Não foi possível confirmar o código. Tente novamente.');
      setCode(''); onVerified();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível confirmar o código.'); }
    finally { setLoading(false); }
  }
  const beginning = mode === 'setup' && !configured && !uri;
  return <main className="auth-page single-page mfa-page"><div className="orb orb-top"/><section className="auth-shell single-card mfa-card">
    <header className="single-header"><a className="brand" href="/login"><span className="brand-mark">✳</span><span>planora</span></a><button className="mfa-signout" type="button" onClick={onSignOut}>Sair</button></header>
    <div className="single-content"><div className="icon-tile tile-green" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></svg></div>
      <p className="eyebrow muted">SEGURANÇA DA PLATAFORMA</p><h1>{beginning ? 'Proteja seu acesso.' : uri ? 'Configure seu autenticador.' : 'Confirme que é você.'}</h1>
      <p className="description">{beginning ? 'O acesso de superadministrador exige verificação em duas etapas. Confirme sua senha para começar.' : uri ? 'Adicione a chave abaixo ao seu aplicativo autenticador e informe o código gerado.' : 'Digite o código de seis dígitos do seu aplicativo autenticador para abrir o painel.'}</p>
      {beginning ? <form onSubmit={beginSetup}><label htmlFor="mfa-password">Sua senha</label><div className="input-wrap plain"><input id="mfa-password" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required maxLength={128}/></div>{error && <p className="feedback error" role="alert">{error}</p>}<button className="action" disabled={loading}>{loading ? 'Preparando…' : 'Continuar'}</button></form> : <form onSubmit={verify}>
        {uri && <div className="mfa-key"><span>CHAVE DE CONFIGURAÇÃO</span><strong>{key}</strong><a href={uri}>Abrir aplicativo autenticador</a></div>}
        <label htmlFor="mfa-code">Código de verificação</label><div className="input-wrap plain"><input id="mfa-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" value={code} onChange={event => setCode(event.target.value.replace(/[^0-9]/g, '').slice(0, 6))} required/></div>
        {error && <p className="feedback error" role="alert">{error}</p>}<button className="action" disabled={loading}>{loading ? 'Verificando…' : 'Confirmar e acessar'}</button>
      </form>}
      {signOutError && <p className="feedback error" role="alert">{signOutError}</p>}
      {mode === 'setup' && <div className="security-note"><strong>Cuide do seu autenticador</strong><p>Guarde o acesso ao aplicativo. A recuperação do segundo fator ainda não está disponível.</p></div>}
    </div></section></main>;
}

export default function PlatformDashboard() {
  const [access, setAccess] = useState<Access>('loading');
  const [permissions, setPermissions] = useState<string[]>([]);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const draftStore = useRef<CompanyDraftStore>(new Map());
  const previousViewer = useRef<string | null>(null);
  const latestCheck = useRef(0);
  const [signOutError, setSignOutError] = useState('');
  async function signOut() {
    try {
      const res = await post('/api/auth/sign-out', {});
      if (!res.ok) throw new Error('Falha ao sair');
      window.location.assign('/login');
    } catch { setSignOutError('Não foi possível sair. Tente novamente.'); }
  }
  async function refresh(signal?: AbortSignal) {
    const check = ++latestCheck.current;
    const update = (next: Access) => { if (check === latestCheck.current && !signal?.aborted) { if (next === 'signed-out' || next === 'forbidden' || next === 'customer') { draftStore.current.clear(); previousViewer.current = null; setViewerId(null); } setAccess(next); } };
    try {
      const res = await fetch('/api/platform/access', { credentials: 'include', signal });
      if (res.status === 401) return update('signed-out');
      if (res.status === 403) {
        // Customers choose an environment explicitly; Food later filters by the
        // registered ecosystem and the caller's company scope.
        const companyAccess = await fetch('/api/tenant-contexts', { credentials: 'include', signal });
        if (companyAccess.ok) return update('customer');
        return update('forbidden');
      }
      if (res.ok) {
        const data: { code?: string; permissions?: unknown; viewerId?: unknown } = await res.json();
        if (data.code !== 'READY' || typeof data.viewerId !== 'string' || !data.viewerId || !Array.isArray(data.permissions) || !data.permissions.every(value => typeof value === 'string')) return update('unavailable');
        if (check === latestCheck.current && !signal?.aborted) { if (previousViewer.current !== data.viewerId) draftStore.current.clear(); previousViewer.current = data.viewerId; setViewerId(data.viewerId); setPermissions(data.permissions as string[]); setAccess('ready'); }
        return;
      }
      const data: {code?: string} = await res.json();
      if (res.status === 428 && data.code === 'MFA_SETUP_REQUIRED') return update('setup');
      if (res.status === 428 && data.code === 'MFA_REQUIRED') return update('verify');
      return update(data.code === 'MFA_NOT_AVAILABLE' ? 'mfa-unavailable' : 'unavailable');
    } catch (error) { if (!(error instanceof DOMException && error.name === 'AbortError')) update('unavailable'); }
  }
  useEffect(() => {
    const controller = new AbortController();
    const check = () => { if (document.visibilityState === 'visible') void refresh(controller.signal); };
    void refresh(controller.signal);
    const timer = window.setInterval(check, 30000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener('visibilitychange', check); window.removeEventListener('focus', check); };
  }, []);
  const title = access === 'loading' ? 'Verificando acesso…' : access === 'signed-out' ? 'Sua sessão não está ativa.' : access === 'forbidden' ? 'Esta área é restrita.' : 'Não foi possível verificar seu acesso.';
  const description = access === 'forbidden' ? 'O console da plataforma é exclusivo para administradores autorizados.' : access === 'mfa-unavailable' ? 'A verificação em duas etapas está indisponível. Entre em contato com o responsável pela plataforma.' : access === 'unavailable' ? 'Tente novamente em alguns instantes.' : 'Entre com sua conta para continuar.';
  if (access === 'ready' && viewerId) return <Suspense fallback={<div className="platform-empty-state" role="status">Carregando console seguro…</div>}><PlatformShell key={viewerId} viewerId={viewerId} draftStore={draftStore.current} permissions={permissions} onAccessChange={() => void refresh()}/></Suspense>;
  if (access === 'setup' || access === 'verify') return <MfaGate key={access} mode={access} onVerified={() => { setAccess('loading'); void refresh(); }} onSignOut={() => void signOut()} signOutError={signOutError}/>;
  if (access === 'customer') return <main className="auth-page single-page"><section className="auth-shell single-card"><a className="brand" href="/login"><span className="brand-mark">✳</span><span>planora</span></a><div className="single-content"><h1>Escolha seu ambiente.</h1><p className="description">As empresas de alimentação vinculadas à sua conta aparecem no Planora Food.</p><a className="action" href="/food">Abrir Planora Food</a><button className="mfa-signout" type="button" onClick={signOut}>Sair da conta</button>{signOutError && <p className="feedback error" role="alert">{signOutError}</p>}</div></section></main>;
  return <main className="auth-page single-page"><section className="auth-shell single-card"><a className="brand" href="/login"><span className="brand-mark">✳</span><span>planora</span></a><div className="single-content"><h1>{title}</h1><p className="description">{access !== 'loading' && description}</p>{access === 'forbidden' ? <button className="action" type="button" onClick={signOut}>Sair da conta</button> : access !== 'loading' && <a href="/login">Voltar ao login</a>}{signOutError && <p className="feedback error" role="alert">{signOutError}</p>}</div></section></main>;
}
