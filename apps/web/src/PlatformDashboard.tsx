import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import './platform.css';
const PlatformShell = lazy(() => import('./PlatformShell'));
import type { CompanyDraftStore } from './PlatformCompanyCreate';
import PlatformTotpSetup from './PlatformTotpSetup';

type Access = 'loading' | 'signed-out' | 'forbidden' | 'customer' | 'mfa-unavailable' | 'setup' | 'verify' | 'ready' | 'unavailable';
async function post(path: string, body: object): Promise<Response> {
  return fetch(path, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

function MfaGate({mode,onVerified,onSkip,onSignOut,signOutError,skipError}:{
 mode:'setup'|'verify';onVerified:()=>void;onSkip:()=>void;onSignOut:()=>void;
 signOutError:string;skipError:string
}){
 const [code,setCode]=useState('');
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 async function verify(event:FormEvent){
  event.preventDefault();setError('');setBusy(true);
  try{
   const response=await post('/api/platform/verify-mfa',{code});
   if(!response.ok)throw Error(response.status===429?'Muitas tentativas. Aguarde alguns minutos.':
     'Código inválido ou expirado. Confira seu aplicativo autenticador.');
   setCode('');onVerified();
  }catch(cause){setError(cause instanceof Error?cause.message:'Não foi possível confirmar o código.');}
  finally{setBusy(false);}
 }
 return <main className="auth-page single-page mfa-page"><div className="orb orb-top"/>
  <section className="auth-shell single-card mfa-card">
   <header className="single-header"><a className="brand" href="/login"><span className="brand-mark">✳</span><span>planora</span></a>
    <Button className="mfa-signout" type="button" onClick={onSignOut} variant="ghost">Sair</Button></header>
   <div className="single-content"><div className="icon-tile tile-green" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></svg></div>
    <p className="eyebrow muted">SEGURANÇA DA PLATAFORMA</p>
    <h1>{mode==='setup'?'Proteção extra, no seu tempo.':'Confirme que é você.'}</h1>
    {mode==='setup'?<>
      <p className="description">Você pode configurar o aplicativo autenticador agora ou pular por enquanto. Sem ativá-lo, o Superadmin fica disponível somente para consultas.</p>
      <PlatformTotpSetup onConfigured={onVerified}/>
      <Button className="mfa-skip-option" type="button" onClick={onSkip} variant="ghost">Pular por enquanto · somente leitura</Button>
      {skipError&&<p role="alert" className="feedback error">{skipError}</p>}
    </>:<>
      <p className="description">Você ativou o autenticador nesta conta. Informe o código de seis dígitos para continuar.</p>
      <form onSubmit={verify}>
       <Label htmlFor="mfa-code">Código do autenticador</Label>
       <div className="input-wrap plain"><Input id="mfa-code" type="text" inputMode="numeric"
        autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000"
        value={code} onChange={event=>setCode(event.target.value.replace(/\D/g,'').slice(0,6))} required/></div>
       <Button className="action" disabled={busy||code.length!==6} variant="ghost">{busy?'Verificando…':'Confirmar acesso'}</Button>
       {error&&<p role="alert" className="feedback error">{error}</p>}
      </form>
    </>}
    {signOutError&&<p role="alert" className="feedback error">{signOutError}</p>}
   </div>
  </section>
 </main>;
}

export default function PlatformDashboard() {
  const [access, setAccess] = useState<Access>('loading');
  const [limited,setLimited]=useState(false);
  const [skipError,setSkipError]=useState('');
  const [permissions, setPermissions] = useState<string[]>([]);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const draftStore = useRef<CompanyDraftStore>(new Map());
  const previousViewer = useRef<string | null>(null);
  const latestCheck = useRef(0);
  const [signOutError, setSignOutError] = useState('');
  async function skipSetup(){
    setSkipError('');
    try{
      const response=await post('/api/platform/skip-mfa',{});
      if(!response.ok)throw Error('SKIP_DENIED');
      await refresh();
    }catch{setSkipError('Não foi possível adiar a configuração. Tente novamente.');}
  }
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
        const data: { code?: string; permissions?: unknown; viewerId?: unknown;limited?:unknown } = await res.json();
        if (data.code !== 'READY' || typeof data.viewerId !== 'string' || !data.viewerId || !Array.isArray(data.permissions) || !data.permissions.every(value => typeof value === 'string')) return update('unavailable');
        if (check === latestCheck.current && !signal?.aborted) { if (previousViewer.current !== data.viewerId) draftStore.current.clear(); previousViewer.current = data.viewerId; setViewerId(data.viewerId); setPermissions(data.permissions as string[]); setLimited(data.limited===true); setAccess('ready'); }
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
  if (access === 'ready' && viewerId) return <Suspense fallback={<div className="platform-empty-state" role="status">Carregando console seguro…</div>}><PlatformShell key={viewerId} viewerId={viewerId} draftStore={draftStore.current} permissions={permissions} mfaLimited={limited} onAccessChange={() => void refresh()}/></Suspense>;
  if (access === 'setup' || access === 'verify') return <MfaGate key={access} mode={access} onVerified={() => { setAccess('loading'); void refresh(); }} onSkip={()=>void skipSetup()} skipError={skipError} onSignOut={() => void signOut()} signOutError={signOutError}/>;
  if (access === 'customer') return <main className="auth-page single-page"><section className="auth-shell single-card"><a className="brand" href="/login"><span className="brand-mark">✳</span><span>planora</span></a><div className="single-content"><h1>Escolha seu ambiente.</h1><p className="description">As empresas de alimentação vinculadas à sua conta aparecem no Planora Food.</p><a className="action" href="/food">Abrir Planora Food</a><Button className="mfa-signout" type="button" onClick={signOut} variant="ghost">Sair da conta</Button>{signOutError && <p className="feedback error" role="alert">{signOutError}</p>}</div></section></main>;
  return <main className="auth-page single-page"><section className="auth-shell single-card"><a className="brand" href="/login"><span className="brand-mark">✳</span><span>planora</span></a><div className="single-content"><h1>{title}</h1><p className="description">{access !== 'loading' && description}</p>{access === 'forbidden' ? <Button className="action" type="button" onClick={signOut} variant="ghost">Sair da conta</Button> : access !== 'loading' && <a href="/login">Voltar ao login</a>}{signOutError && <p className="feedback error" role="alert">{signOutError}</p>}</div></section></main>;
}
