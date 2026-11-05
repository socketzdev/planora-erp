import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Desk as Table, Plus } from '@phosphor-icons/react';
import { FoodHeading } from './FoodDashboardUI';
import type { FoodCompany } from './food-company-access.mjs';
import { createFoodTable, FoodTablesError, getFoodBranches, getFoodTables, type FoodBranch, type FoodTable, type FoodTableInput } from './food-tables-api.mjs';
import { currentFoodData, foodBranchSelection, foodContextKey, foodRequestPayload } from './food-context.mjs';

type Result = { context: string; tables: FoodTable[]; canManage: boolean };

export function FoodRealTables({ company }: { company: FoodCompany }) {
  const [data, setData] = useState<Result | null>(null);
  const [branches, setBranches] = useState<FoodBranch[] | null>(null), [branchId, setBranchId] = useState('');
  const [loading, setLoading] = useState(true), [revision, setRevision] = useState(0), [formOpen, setFormOpen] = useState(false), [saving, setSaving] = useState(false);
  const [name, setName] = useState(''), [area, setArea] = useState('Salão'), [capacity, setCapacity] = useState('');
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const request = useRef<{ payload: string; key: string } | null>(null);
  const context = foodContextKey(company, branchId), activeContext = useRef(context);
  activeContext.current = context;
  const currentData = currentFoodData(data, context, loading);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    async function load() {
      const units = await getFoodBranches(fetch, company, controller.signal);
      if (controller.signal.aborted) return;
      setBranches(units);
      const { selected, changed } = foodBranchSelection(branchId, units);
      if (changed) { setData(null); setFormOpen(false); setName(''); setArea('Salão'); setCapacity(''); setNotice(''); request.current = null; setBranchId(selected); if (selected) return; }
      if (!selected) { setData(null); setError(''); setLoading(false); return; }
      const result = await getFoodTables(fetch, company, selected, controller.signal);
      if (!controller.signal.aborted) { setData({ ...result, context: foodContextKey(company, selected) }); setError(''); setLoading(false); }
    }
    void load().catch(reason => {
      if (controller.signal.aborted) return;
      setData(null); setLoading(false);
      setError(reason instanceof FoodTablesError && reason.status === 401 ? 'Sua sessão expirou. Entre novamente para consultar as mesas.' : reason instanceof FoodTablesError && reason.status === 404 ? 'A empresa ou unidade não está disponível para sua conta.' : 'Não foi possível carregar as mesas. Tente novamente.');
    });
    return () => controller.abort();
  }, [company, branchId, revision]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !currentData?.canManage || !branchId) return;
    const input: FoodTableInput = { name: name.trim(), area: area.trim(), capacity: capacity ? Number(capacity) : null };
    if (!input.name || !input.area || (input.capacity !== null && (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 30))) { setError('Confira o nome, o ambiente e a capacidade da mesa.'); return; }
    const payload = foodRequestPayload(context, input);
    if (!request.current || request.current.payload !== payload) request.current = { payload, key: crypto.randomUUID() };
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await createFoodTable(fetch, company, branchId, input, request.current.key);
      if (activeContext.current !== context) return;
      setData(previous => previous?.context === context ? { ...previous, tables: previous.tables.some(table => table.id === result.table.id) ? previous.tables : [...previous.tables, result.table] } : previous);
      setName(''); setCapacity(''); setFormOpen(false); request.current = null;
      setNotice(result.replayed ? 'O cadastro anterior foi confirmado.' : 'Mesa cadastrada.');
      setRevision(value => value + 1);
    } catch (reason) {
      if (activeContext.current !== context) return;
      if (reason instanceof FoodTablesError && reason.status === 401) { setData(null); setFormOpen(false); setError('Sua sessão expirou. Entre novamente para consultar as mesas.'); }
      else if (reason instanceof FoodTablesError && reason.status === 404) { setData(null); setFormOpen(false); setError('A empresa não está disponível para o Planora Food ou seu acesso foi alterado.'); }
      else if (reason instanceof FoodTablesError && reason.status === 403) { setData(previous => previous ? { ...previous, canManage: false } : null); setFormOpen(false); setError('Sua permissão de cadastro foi alterada.'); }
      else if (reason instanceof FoodTablesError && reason.code === 'TABLE_CONFLICT') setError('Já existe uma mesa com esse nome neste ambiente.');
      else if (reason instanceof FoodTablesError && reason.code === 'IDEMPOTENCY_CONFLICT') setError('Esta tentativa já foi usada para outro cadastro.');
      else setError('Não foi possível confirmar o cadastro. Tente novamente com os mesmos dados.');
    } finally { setSaving(false); }
  }

  return <><FoodHeading title="Mesas" description={`Mesas cadastradas em ${company.name}.`}>{branches && branches.length > 1 ? <label className="fd-real-branch">Unidade<select value={branchId} disabled={saving} onChange={event => { setData(null); setFormOpen(false); setName(''); setArea('Salão'); setCapacity(''); setError(''); setNotice(''); setLoading(true); request.current = null; setBranchId(event.target.value); }}>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label> : branches?.length === 1 ? <span className="fd-static-chip">{branches[0].name}</span> : null}{currentData?.canManage && <button className="fd-primary" type="button" onClick={() => { setFormOpen(value => !value); setError(''); setNotice(''); }} aria-expanded={formOpen}><Plus size={17}/> Nova mesa</button>}</FoodHeading>
    {loading && <section className="fd-panel fd-real-empty" role="status">Carregando mesas…</section>}
    {error && <div className="fd-real-feedback is-error" role="alert">{error}{!currentData && <button type="button" className="fd-secondary" onClick={() => { setError(''); setLoading(true); setRevision(value => value + 1); }}>Tentar novamente</button>}</div>}
    {notice && <p className="fd-real-feedback" role="status">{notice}</p>}
    {!loading && !error && branches?.length === 0 && <section className="fd-panel fd-real-empty"><span className="fd-metric-icon"><Table size={22}/></span><h2>Nenhuma unidade disponível</h2><p>É necessário ter acesso a uma unidade para consultar suas mesas.</p></section>}
    {formOpen && currentData?.canManage && <form className="fd-panel fd-real-form" onSubmit={event => void submit(event)}><h2>Cadastrar mesa</h2><div><label>Nome da mesa<input value={name} onChange={event => setName(event.target.value)} required maxLength={60} placeholder="Ex.: Mesa 01" disabled={saving}/></label><label>Ambiente<input value={area} onChange={event => setArea(event.target.value)} required maxLength={60} placeholder="Ex.: Salão" disabled={saving}/></label><label>Capacidade <span>(opcional)</span><input type="number" min="1" max="30" step="1" value={capacity} onChange={event => setCapacity(event.target.value)} placeholder="Pessoas" disabled={saving}/></label></div><div className="fd-real-form-actions"><button className="fd-secondary" type="button" disabled={saving} onClick={() => setFormOpen(false)}>Cancelar</button><button className="fd-primary" type="submit" disabled={saving}>{saving ? 'Salvando…' : 'Salvar mesa'}</button></div></form>}
    {currentData && <><div className="fd-real-summary"><strong>{currentData.tables.length} {currentData.tables.length === 1 ? 'mesa cadastrada' : 'mesas cadastradas'}</strong><span>A ocupação será exibida quando as comandas estiverem integradas.</span></div>{currentData.tables.length ? <div className="fd-real-grid">{currentData.tables.map(table => <article className="fd-dining-table fd-real-table" key={table.id}><Table size={25}/><strong>{table.name}</strong><span>{table.area}</span><small>{table.capacity ? `Até ${table.capacity} pessoas` : 'Capacidade não informada'}</small></article>)}</div> : <section className="fd-panel fd-real-empty"><span className="fd-metric-icon"><Table size={22}/></span><h2>Nenhuma mesa cadastrada</h2><p>{currentData.canManage ? 'Cadastre as mesas para organizar os ambientes da sua empresa.' : 'O cadastro de mesas depende da permissão de gerenciamento.'}</p></section>}</>}
  </>;
}
