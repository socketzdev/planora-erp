import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { companyDate, tenantStatus, type CompanyPage } from './platform-company-data';

export default function PlatformCompanies({ onAccessChange, canCreate, canViewDetails, onCreate, refreshKey }: {onAccessChange: () => void; canCreate: boolean; canViewDetails: boolean; onCreate: () => void; refreshKey:number}) {
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [pageIndex, setPageIndex] = useState(0);
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState<CompanyPage | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const accessChange = useRef(onAccessChange);
  accessChange.current = onAccessChange;
  const cursor = cursors[pageIndex];

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setPage(null); setError('');
    const params = new URLSearchParams({ limit: '20' });
    if (query) params.set('query', query);
    if (cursor) params.set('cursor', cursor);
    void (async () => {
      try {
        const response = await fetch(`/api/platform/companies?${params}`, { credentials: 'include', signal: controller.signal });
        if (controller.signal.aborted) return;
        if ([401, 403, 428].includes(response.status)) { setError('Seu acesso mudou. Verificando novamente…'); accessChange.current(); return; }
        if (response.status === 400) { setError('A consulta não está mais disponível. Atualize a lista e tente novamente.'); return; }
        if (!response.ok) throw new Error('Consulta indisponível');
        const data: CompanyPage = await response.json();
        if (!controller.signal.aborted) setPage(data);
      } catch (cause) {
        if (!(cause instanceof DOMException && cause.name === 'AbortError')) setError('Não foi possível carregar as empresas. Tente novamente.');
      } finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [query, cursor, revision, refreshKey]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setQuery(draft.trim()); setCursors([null]); setPageIndex(0); setRevision(value => value + 1);
  }
  function refresh() { setCursors([null]); setPageIndex(0); setRevision(value => value + 1); }
  function nextPage() {
    if (!page?.nextCursor) return;
    setCursors(previous => [...previous.slice(0, pageIndex + 1), page.nextCursor]);
    setPageIndex(previous => previous + 1);
  }

  return <>
    <div className="platform-intro"><div><p className="platform-eyebrow">CLIENTES DA PLATAFORMA</p><h1>Empresas</h1><p>Consulte as empresas cadastradas nos espaços do Planora.</p></div>{canCreate ? <Button className="company-primary-button company-create-launch" type="button" onClick={onCreate} variant="default"><span aria-hidden="true">+</span> Criar empresa</Button> : <span className="platform-version">DIRETÓRIO DE CLIENTES</span>}</div>
    <section className="company-directory" aria-labelledby="companies-title">
      <div className="company-directory-top"><div><h2 id="companies-title">Diretório de empresas</h2><p>Cadastros mais recentes aparecem primeiro.</p></div>
        <form className="company-search" onSubmit={search}><Label className="platform-filter"><span className="sr-only">Buscar empresa pelo início do nome</span><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><Input type="search" maxLength={100} value={draft} onChange={event => setDraft(event.target.value)} placeholder="Buscar pelo nome"/></Label><Button type="submit" variant="ghost">Buscar</Button></form>
      </div>
      {loading ? <div className="company-state" role="status">Carregando empresas…</div> : error ? <div className="company-state" role="alert">{error} <Button type="button" onClick={refresh} variant="ghost">Atualizar lista</Button></div> : !page?.companies.length ? <div className="company-state" role="status">{query ? 'Nenhuma empresa encontrada para essa busca.' : 'Nenhuma empresa cadastrada até o momento.'}</div> : <div className="company-table-wrap"><Table className="company-table"><TableHeader><TableRow><TableHead scope="col">EMPRESA</TableHead><TableHead scope="col">SITUAÇÃO DO ESPAÇO</TableHead><TableHead scope="col">CADASTRADA EM</TableHead></TableRow></TableHeader><TableBody>{page.companies.map(company => <TableRow key={`${company.tenantId}:${company.id}`}><TableCell><span className="company-name-mark" aria-hidden="true">{([...company.name.trim()][0] ?? '•').toLocaleUpperCase('pt-BR')}</span>{canViewDetails ? <a className="company-name-link" href={`/app/empresas/${encodeURIComponent(company.tenantId)}/${encodeURIComponent(company.id)}`}>{company.name}</a> : <strong>{company.name}</strong>}</TableCell><TableCell><span className={`company-status ${company.tenantStatus === 'active' ? 'is-active' : ''}`}>{tenantStatus(company.tenantStatus)}</span></TableCell><TableCell><span className="company-date-label">Cadastrada em </span>{companyDate(company.createdAt)}</TableCell></TableRow>)}</TableBody></Table></div>}
      <div className="company-pagination"><span>{query ? `Busca: ${query}` : 'Todos os cadastros'} · Página {pageIndex + 1}</span><div><Button type="button" disabled={loading || pageIndex === 0} onClick={() => setPageIndex(value => value - 1)} variant="ghost">Anterior</Button><Button type="button" disabled={loading || !page?.nextCursor} onClick={nextPage} variant="ghost">Próxima</Button></div></div>
    </section>
    <p className="platform-caption">Novos cadastros iniciam a preparação automaticamente. A ativação permanece condicionada à aprovação do responsável e à configuração do plano.</p>
  </>;
}
