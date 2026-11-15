import { Button } from "@/components/ui/button";
import { useEffect, useState } from 'react';

type OwnerLink = { id: string; companyName: string; createdAt: string; expiresAt: string };
type Status = 'loading' | 'signed-out' | 'ready' | 'error';

async function call(path: string, method: 'GET' | 'POST'): Promise<Response> {
  return fetch(path, {
    method,
    credentials: 'include',
    headers: method === 'POST' ? { 'Content-Type': 'application/json', Origin: window.location.origin } : undefined,
    ...(method === 'POST' ? { body: '{}' } : {}),
  });
}

const dateFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
const when = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'data desconhecida' : dateFmt.format(date);
};

export default function OwnerLink() {
  const [status, setStatus] = useState<Status>('loading');
  const [links, setLinks] = useState<OwnerLink[]>([]);
  const [resolved, setResolved] = useState<Record<string, 'accepted' | 'refused'>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading'); setMessage('');
    call('/api/owner-links', 'GET').then(async response => {
      if (controller.signal.aborted) return;
      if (response.status === 401 || response.status === 403) { setLinks([]); setStatus('signed-out'); return; }
      if (!response.ok) throw new Error('indisponível');
      const data = await response.json() as { links?: unknown };
      if (!Array.isArray(data.links)) throw new Error('resposta inválida');
      const valid = data.links.every(item => item && typeof item === 'object'
        && typeof (item as OwnerLink).id === 'string' && typeof (item as OwnerLink).companyName === 'string'
        && typeof (item as OwnerLink).createdAt === 'string' && typeof (item as OwnerLink).expiresAt === 'string');
      if (!valid) throw new Error('resposta inválida');
      setLinks(data.links as OwnerLink[]);
      setStatus('ready');
    }).catch(() => { if (!controller.signal.aborted) { setLinks([]); setStatus('error'); } });
    return () => controller.abort();
  }, [revision]);

  async function decide(link: OwnerLink, action: 'accept' | 'refuse') {
    if (busy) return;
    setBusy(link.id); setMessage('');
    try {
      const response = await call(`/api/owner-links/${encodeURIComponent(link.id)}/${action}`, 'POST');
      if ([401, 403].includes(response.status)) { setStatus('signed-out'); return; }
      if (response.status === 409) { setMessage(action === 'accept' ? 'Este vínculo não está mais disponível. Atualize a lista.' : 'Este vínculo não pode mais ser recusado. Atualize a lista.'); setRevision(value => value + 1); return; }
      if (response.status === 404) { setMessage('Vínculo não encontrado. Atualize a lista.'); setRevision(value => value + 1); return; }
      if (!response.ok) throw new Error('falha');
      setResolved(current => ({ ...current, [link.id]: action === 'accept' ? 'accepted' : 'refused' }));
      setConfirming(null);
    } catch { setMessage('Não foi possível concluir. Tente novamente.'); }
    finally { setBusy(null); }
  }

  return <main className="auth-page single-page vinculo-page"><section className="auth-shell single-card">
    <header className="single-header"><a className="brand-tile" href="/login" aria-label="Planora, início"><span className="brand-tile-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"><path d="M12 2.6v18.8M2.6 12h18.8M5.4 5.4l13.2 13.2M18.6 5.4 5.4 18.6"/></svg></span><span>planora</span></a></header>
    <div className="single-content">
      <p className="eyebrow muted">RESPONSABILIDADE PELO ESPAÇO</p>
      <h1>Confirme um vínculo.</h1>
      <p className="description">A equipe Planora indicou a sua conta como responsável por um espaço. Ao aceitar, a sua conta passa a ter o vínculo e os escopos de acesso à empresa. O acesso só é liberado quando o provisionamento é concluído e a empresa é ativada.</p>
      {status === 'loading' && <p role="status" className="feedback">Verificando os vínculos da sua conta…</p>}
      {status === 'signed-out' && <p role="alert" className="feedback error">Entre para ver os vínculos da sua conta. <a href="/login">Fazer login</a></p>}
      {status === 'error' && <div className="feedback error" role="alert">Não foi possível carregar os vínculos. <Button className="link-button" type="button" onClick={() => setRevision(value => value + 1)} variant="ghost">Tentar novamente</Button></div>}
      {status === 'ready' && links.length === 0 && <p className="feedback" role="status">Não há vínculos pendentes para a sua conta. Se você esperava uma indicação, fale com a equipe Planora.</p>}
      {status === 'ready' && links.length > 0 && <ul className="vinculo-list">{links.map(link => {
        const done = resolved[link.id];
        return <li className="vinculo-item" key={link.id}>
          <div className="vinculo-item-body">
            <strong>{link.companyName}</strong>
            <small>Indicado em {when(link.createdAt)} · válido até {when(link.expiresAt)}</small>
            {done === 'accepted' && <p className="vinculo-done" role="status">Vínculo aceito. O espaço será liberado quando a equipe Planora concluir o provisionamento e ativar a empresa.</p>}
            {done === 'refused' && <p className="vinculo-done" role="status">Vínculo recusado. Nada foi alterado no seu acesso.</p>}
          </div>
          {!done && <div className="vinculo-actions">
            <Button className="company-primary-button" type="button" disabled={busy === link.id} onClick={() => void decide(link, 'accept')} variant="ghost">{busy === link.id ? 'Processando…' : 'Aceitar vínculo'}</Button>
            {confirming === link.id
              ? <span className="vinculo-confirm"><span>Recusar este vínculo?</span><Button className="company-secondary-button" type="button" disabled={busy === link.id} onClick={() => setConfirming(null)} variant="ghost">Manter</Button><Button className="company-secondary-button" type="button" disabled={busy === link.id} onClick={() => void decide(link, 'refuse')} variant="ghost">Confirmar recusa</Button></span>
              : <Button className="company-secondary-button" type="button" disabled={busy === link.id} onClick={() => setConfirming(link.id)} variant="ghost">Recusar</Button>}
          </div>}
        </li>;
      })}</ul>}
      {message && <p className="feedback error" role="alert">{message}</p>}
      <p className="bottom-link"><a href="/login">Voltar para o login</a></p>
    </div>
  </section></main>;
}
