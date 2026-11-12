import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowsDownUp, Plus, UsersThree, X } from '@phosphor-icons/react';
import { FoodHeading, FoodSearch } from './FoodDashboardUI';
import type { FoodCompany } from './food-company-access.mjs';
import { getFoodBranches, type FoodBranch } from './food-tables-api.mjs';
import { currentFoodData, foodBranchSelection, foodContextKey, foodRequestPayload } from './food-context.mjs';
import { FoodCustomersError, createFoodCustomer, getFoodCustomers, updateFoodCustomer, validateCustomerInput, type FoodCustomer } from './food-customers-api.mjs';
import { FoodStockError, adjustFoodStock, createFoodStockItem, getFoodStock, parseStockQuantity, validateStockInput, type FoodStockItem, type FoodStockUnit } from './food-stock-api.mjs';

type CompanyPageProps = { company: FoodCompany };
type CustomersResult = { context: string; customers: FoodCustomer[]; canManage: boolean };
type StockResult = { context: string; items: FoodStockItem[]; canManage: boolean };
const stockUnits: FoodStockUnit[] = ['un', 'kg', 'g', 'l', 'ml'];
const unitLabel: Record<FoodStockUnit, string> = { un: 'unidades', kg: 'kg', g: 'g', l: 'litros', ml: 'ml' };
const adjustReasons = [['compra', 'Compra'], ['consumo', 'Consumo'], ['perda', 'Perda']] as const;
type AdjustReason = (typeof adjustReasons)[number][0];

const phoneLabel = (phone: string) => phone.length === 11 ? `(${phone.slice(0, 2)}) ${phone.slice(2, 7)}-${phone.slice(7)}` : phone.length === 10 ? `(${phone.slice(0, 2)}) ${phone.slice(2, 6)}-${phone.slice(6)}` : phone;
const formatQuantity = (value: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(value);

function useBranches(company: FoodCompany) {
  const [branches, setBranches] = useState<FoodBranch[] | null>(null);
  const [branchId, setBranchId] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    getFoodBranches(fetch, company, controller.signal)
      .then(list => { if (controller.signal.aborted) return; setBranches(list); setBranchId(current => foodBranchSelection(current, list).selected); })
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar as unidades.'); });
    return () => controller.abort();
  }, [company]);
  return { branches, branchId, setBranchId, error };
}

function BranchPicker({ branches, branchId, onChange, disabled }: { branches: FoodBranch[] | null; branchId: string; onChange: (id: string) => void; disabled: boolean }) {
  if (branches && branches.length > 1) return <label className="fd-real-branch">Unidade<select value={branchId} disabled={disabled} onChange={event => onChange(event.target.value)}>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>;
  return branches?.length === 1 ? <span className="fd-static-chip">{branches[0].name}</span> : null;
}

export function ClientesPage({ company }: CompanyPageProps) {
  const { branches, branchId, setBranchId, error: branchError } = useBranches(company);
  const [data, setData] = useState<CustomersResult | null>(null);
  const [loading, setLoading] = useState(true); const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState(''); const [formOpen, setFormOpen] = useState(false); const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<FoodCustomer | null>(null);
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [notes, setNotes] = useState('');
  const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const request = useRef<{ payload: string; key: string } | null>(null);
  const context = foodContextKey(company, branchId); const activeContext = useRef(context); activeContext.current = context;
  const currentData = currentFoodData(data, context, loading);

  useEffect(() => {
    if (!branchId) return;
    const controller = new AbortController(); setLoading(true);
    getFoodCustomers(fetch, company, branchId, controller.signal)
      .then(result => { if (controller.signal.aborted) return; setData({ context, customers: result.customers, canManage: result.canManage }); setLoading(false); })
      .catch(() => { if (!controller.signal.aborted) { setData(null); setLoading(false); setError('Não foi possível carregar os clientes.'); } });
    return () => controller.abort();
  }, [company, branchId, context, revision]);

  function resetForm() {
    setFormOpen(false); setEditing(null); setName(''); setPhone(''); setNotes(''); setError('');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const input = validateCustomerInput({ name, phone, notes });
    if (!input) { setError('Informe o nome. O telefone, se preenchido, precisa ter DDD e 8 a 13 dígitos.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      if (editing) {
        const customer = await updateFoodCustomer(fetch, company, branchId, editing.id, input);
        if (activeContext.current !== context) return;
        setData(previous => previous?.context === context ? { ...previous, customers: previous.customers.map(item => item.id === customer.id ? customer : item) } : previous);
        setNotice('Cliente atualizado.');
      } else {
        const payload = foodRequestPayload(context, input);
        if (!request.current || request.current.payload !== payload) request.current = { payload, key: crypto.randomUUID() };
        const result = await createFoodCustomer(fetch, company, branchId, input, request.current.key);
        if (activeContext.current !== context) return;
        setData(previous => previous?.context === context ? { ...previous, customers: previous.customers.some(item => item.id === result.customer.id) ? previous.customers : [...previous.customers, result.customer] } : previous);
        setNotice(result.replayed ? 'O cadastro anterior foi confirmado.' : 'Cliente cadastrado.');
      }
      request.current = null;
      resetForm();
    } catch (reason) {
      if (activeContext.current !== context) return;
      if (reason instanceof FoodCustomersError && reason.status === 401) { setData(null); setError('Sua sessão expirou. Entre novamente.'); }
      else setError(reason instanceof FoodCustomersError && reason.status === 403 ? 'Você não gerencia esta unidade.' : 'Não foi possível salvar o cliente. Tente novamente.');
    } finally { setSaving(false); }
  }

  const term = query.trim().toLocaleLowerCase('pt-BR');
  const visible = (currentData?.customers ?? []).filter(customer => !term || customer.name.toLocaleLowerCase('pt-BR').includes(term) || customer.phone.includes(term.replace(/\D/g, '')));
  return <>
    <FoodHeading title="Clientes" description={`Cadastro de clientes de ${company.name}.`}>
      <BranchPicker branches={branches} branchId={branchId} disabled={saving} onChange={id => { setData(null); setBranchId(id); resetForm(); setNotice(''); }} />
      {currentData?.canManage && <button className="fd-primary" type="button" onClick={() => { setFormOpen(value => !value); setEditing(null); setName(''); setPhone(''); setNotes(''); setError(''); setNotice(''); }} aria-expanded={formOpen}><Plus size={17}/> Novo cliente</button>}
    </FoodHeading>
    {branchError && <div className="fd-real-feedback is-error" role="alert">{branchError}</div>}
    {formOpen && currentData?.canManage && <form className="fd-panel fd-real-form" onSubmit={event => void submit(event)}>
      <h2>{editing ? `Editar ${editing.name}` : 'Cadastrar cliente'}</h2>
      <div>
        <label>Nome<input value={name} onChange={event => setName(event.target.value)} required maxLength={100} placeholder="Ex.: Maria Souza" disabled={saving}/></label>
        <label>Telefone <span>(opcional)</span><input value={phone} onChange={event => setPhone(event.target.value)} inputMode="tel" maxLength={20} placeholder="Ex.: (11) 98888-7777" disabled={saving}/></label>
        <label>Observações <span>(opcional)</span><input value={notes} onChange={event => setNotes(event.target.value)} maxLength={200} placeholder="Ex.: sem cebola" disabled={saving}/></label>
      </div>
      <div className="fd-real-form-actions"><button className="fd-secondary" type="button" disabled={saving} onClick={resetForm}>Cancelar</button><button className="fd-primary" type="submit" disabled={saving}>{saving ? 'Salvando…' : editing ? 'Salvar alterações' : 'Salvar cliente'}</button></div>
    </form>}
    {loading && <section className="fd-panel fd-real-empty" role="status">Carregando clientes…</section>}
    {error && <div className="fd-real-feedback is-error" role="alert">{error}{!currentData && <button type="button" className="fd-secondary" onClick={() => { setError(''); setRevision(value => value + 1); }}>Tentar novamente</button>}</div>}
    {notice && <div className="fd-real-feedback" role="status">{notice}<button type="button" aria-label="Fechar aviso" onClick={() => setNotice('')}><X size={16}/></button></div>}
    {currentData && <>
      <FoodSearch value={query} onChange={setQuery} placeholder="Buscar cliente por nome ou telefone"/>
      <p className="fd-real-summary"><strong>{visible.length} {visible.length === 1 ? 'cliente' : 'clientes'}</strong><span>{term ? 'no filtro atual' : 'cadastrados nesta unidade'}</span></p>
      {visible.length === 0
        ? <section className="fd-panel fd-real-empty"><span className="fd-metric-icon"><UsersThree size={22}/></span><h2>{term ? 'Nenhum cliente encontrado' : 'Nenhum cliente cadastrado'}</h2><p>{term ? 'Tente outro nome ou telefone.' : 'Cadastre o primeiro cliente para reutilizar os dados no atendimento.'}</p></section>
        : <ul className="fd-inset-list">{visible.map(customer => <li className="fd-inset-row" key={customer.id}>
          <div className="fd-inset-main"><strong>{customer.name}</strong><small>{customer.phone ? phoneLabel(customer.phone) : 'Sem telefone'}{customer.notes ? ` · ${customer.notes}` : ''}</small></div>
          {currentData.canManage && <div className="fd-inset-side"><button type="button" className="fd-secondary fd-mini" onClick={() => { setEditing(customer); setName(customer.name); setPhone(phoneLabel(customer.phone)); setNotes(customer.notes); setFormOpen(true); setError(''); setNotice(''); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Editar</button></div>}
        </li>)}</ul>}
      <p className="fd-real-summary"><span>O vínculo do cliente com a mesa será adicionado em uma próxima etapa; hoje o cadastro é independente do atendimento.</span></p>
    </>}
  </>;
}

export function EstoquePage({ company }: CompanyPageProps) {
  const { branches, branchId, setBranchId, error: branchError } = useBranches(company);
  const [data, setData] = useState<StockResult | null>(null);
  const [loading, setLoading] = useState(true); const [revision, setRevision] = useState(0);
  const [formOpen, setFormOpen] = useState(false); const [saving, setSaving] = useState(false);
  const [name, setName] = useState(''); const [unit, setUnit] = useState<FoodStockUnit>('un'); const [initial, setInitial] = useState(''); const [min, setMin] = useState('');
  const [adjusting, setAdjusting] = useState<FoodStockItem | null>(null); const [delta, setDelta] = useState(''); const [reason, setReason] = useState<AdjustReason>('compra'); const [adjustNote, setAdjustNote] = useState('');
  const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const request = useRef<{ payload: string; key: string } | null>(null);
  const adjustmentRequest = useRef<{ payload: string; key: string } | null>(null);
  const context = foodContextKey(company, branchId); const activeContext = useRef(context); activeContext.current = context;
  const currentData = currentFoodData(data, context, loading);

  useEffect(() => {
    if (!branchId) return;
    const controller = new AbortController(); setLoading(true);
    getFoodStock(fetch, company, branchId, controller.signal)
      .then(result => { if (controller.signal.aborted) return; setData({ context, items: result.items, canManage: result.canManage }); setLoading(false); })
      .catch(() => { if (!controller.signal.aborted) { setData(null); setLoading(false); setError('Não foi possível carregar o estoque.'); } });
    return () => controller.abort();
  }, [company, branchId, context, revision]);

  function resetForm() { setFormOpen(false); setName(''); setUnit('un'); setInitial(''); setMin(''); setError(''); }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const input = validateStockInput({ name, unit, quantity: initial || '0', minQuantity: min || '0' });
    if (!input) { setError('Informe o nome e quantidades válidas, com até três casas decimais.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      const payload = foodRequestPayload(context, input);
      if (!request.current || request.current.payload !== payload) request.current = { payload, key: crypto.randomUUID() };
      const result = await createFoodStockItem(fetch, company, branchId, input, request.current.key);
      if (activeContext.current !== context) return;
      setData(previous => previous?.context === context ? { ...previous, items: previous.items.some(item => item.id === result.item.id) ? previous.items : [...previous.items, result.item] } : previous);
      request.current = null; resetForm(); setNotice(result.replayed ? 'O cadastro anterior foi confirmado.' : 'Item cadastrado.');
    } catch (reason) {
      if (activeContext.current !== context) return;
      if (reason instanceof FoodStockError && reason.status === 401) { setData(null); setError('Sua sessão expirou. Entre novamente.'); }
      else if (reason instanceof FoodStockError && reason.status === 409) setError('Já existe um item com esse nome nesta unidade.');
      else setError(reason instanceof FoodStockError && reason.status === 403 ? 'Você não gerencia esta unidade.' : 'Não foi possível cadastrar o item. Tente novamente.');
    } finally { setSaving(false); }
  }

  async function adjust(event: FormEvent) {
    event.preventDefault();
    if (!adjusting) return;
    const magnitude = parseStockQuantity(delta);
    if (!magnitude) { setError('Informe uma quantidade maior que zero.'); return; }
    const signed = reason === 'compra' ? magnitude : -magnitude;
    setSaving(true); setError(''); setNotice('');
    try {
      const payload = foodRequestPayload(context, { id: adjusting.id, delta: signed, reason, note: adjustNote.trim() });
      if (!adjustmentRequest.current || adjustmentRequest.current.payload !== payload) adjustmentRequest.current = { payload, key: crypto.randomUUID() };
      const item = await adjustFoodStock(fetch, company, branchId, adjusting.id, signed, reason, adjustNote, adjustmentRequest.current.key);
      if (activeContext.current !== context) return;
      setData(previous => previous?.context === context ? { ...previous, items: previous.items.map(entry => entry.id === item.id ? item : entry) } : previous);
      adjustmentRequest.current = null; setAdjusting(null); setDelta(''); setAdjustNote(''); setNotice(`Estoque de ${item.name} atualizado.`);
    } catch (reasonError) {
      if (activeContext.current !== context) return;
      setError(reasonError instanceof FoodStockError && reasonError.code === 'INSUFFICIENT_STOCK' ? 'A saída é maior que o saldo disponível.' : 'Não foi possível ajustar o estoque. Tente novamente.');
    } finally { setSaving(false); }
  }

  return <>
    <FoodHeading title="Estoque" description={`Saldos declarados por ${company.name}.`}>
      <BranchPicker branches={branches} branchId={branchId} disabled={saving} onChange={id => { setData(null); setBranchId(id); resetForm(); setAdjusting(null); adjustmentRequest.current = null; setNotice(''); }} />
      {currentData?.canManage && <button className="fd-primary" type="button" onClick={() => { setName(''); setUnit('un'); setInitial(''); setMin(''); setAdjusting(null); adjustmentRequest.current = null; setNotice(''); setFormOpen(value => !value); }} aria-expanded={formOpen}><Plus size={17}/> Novo item</button>}
    </FoodHeading>
    {branchError && <div className="fd-real-feedback is-error" role="alert">{branchError}</div>}
    {formOpen && currentData?.canManage && <form className="fd-panel fd-real-form" onSubmit={event => void submit(event)}>
      <h2>Cadastrar item</h2>
      <div>
        <label>Nome<input value={name} onChange={event => setName(event.target.value)} required maxLength={100} placeholder="Ex.: Muçarela" disabled={saving}/></label>
        <label>Unidade<select value={unit} onChange={event => setUnit(event.target.value as FoodStockUnit)} disabled={saving}>{stockUnits.map(item => <option key={item} value={item}>{unitLabel[item]}</option>)}</select></label>
        <label>Saldo inicial<input value={initial} onChange={event => setInitial(event.target.value)} inputMode="decimal" placeholder="Ex.: 10" disabled={saving}/></label>
        <label>Mínimo <span>(opcional)</span><input value={min} onChange={event => setMin(event.target.value)} inputMode="decimal" placeholder="Ex.: 2" disabled={saving}/></label>
      </div>
      <div className="fd-real-form-actions"><button className="fd-secondary" type="button" disabled={saving} onClick={resetForm}>Cancelar</button><button className="fd-primary" type="submit" disabled={saving}>{saving ? 'Salvando…' : 'Salvar item'}</button></div>
    </form>}
    {loading && <section className="fd-panel fd-real-empty" role="status">Carregando estoque…</section>}
    {error && <div className="fd-real-feedback is-error" role="alert">{error}{!currentData && <button type="button" className="fd-secondary" onClick={() => { setError(''); setRevision(value => value + 1); }}>Tentar novamente</button>}</div>}
    {notice && <div className="fd-real-feedback" role="status">{notice}<button type="button" aria-label="Fechar aviso" onClick={() => setNotice('')}><X size={16}/></button></div>}
    {currentData && <>
      <p className="fd-real-summary"><strong>{currentData.items.length} {currentData.items.length === 1 ? 'item' : 'itens'}</strong><span>O saldo muda apenas por cadastro ou ajuste registrado.</span></p>
      {currentData.items.length === 0
        ? <section className="fd-panel fd-real-empty"><span className="fd-metric-icon"><ArrowsDownUp size={22}/></span><h2>Nenhum item no estoque</h2><p>Cadastre o primeiro item com saldo inicial e mínimo de reposição.</p></section>
        : <ul className="fd-inset-list">{currentData.items.map(item => {
          const low = item.minQuantity > 0 && item.quantity <= item.minQuantity;
          return <li className="fd-inset-row" key={item.id}>
            <div className="fd-inset-main"><strong>{item.name}</strong><small>{formatQuantity(item.quantity)} {unitLabel[item.unit]}{item.minQuantity > 0 ? ` · mínimo ${formatQuantity(item.minQuantity)}` : ''}</small></div>
            <div className="fd-inset-side">{low && <span className="fd-item-badge is-draft">Repor</span>}{currentData.canManage && <button type="button" className="fd-secondary fd-mini" onClick={() => { setAdjusting(item); adjustmentRequest.current = null; setDelta(''); setReason('compra'); setAdjustNote(''); setError(''); setNotice(''); }}>Ajustar</button>}</div>
          </li>;
        })}</ul>}
      {adjusting && currentData.canManage && <form className="fd-panel fd-real-form" onSubmit={event => void adjust(event)}>
        <h2>Ajustar {adjusting.name}</h2>
        <div>
          <label>Quantidade<input value={delta} onChange={event => setDelta(event.target.value)} inputMode="decimal" required placeholder="Ex.: 5" disabled={saving}/></label>
          <label>Motivo<select value={reason} onChange={event => setReason(event.target.value as typeof reason)} disabled={saving}>{adjustReasons.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Observação <span>(opcional)</span><input value={adjustNote} onChange={event => setAdjustNote(event.target.value)} maxLength={120} placeholder="Ex.: nota 1234" disabled={saving}/></label>
        </div>
        <div className="fd-real-form-actions"><button className="fd-secondary" type="button" disabled={saving} onClick={() => { setAdjusting(null); adjustmentRequest.current = null; setDelta(''); setAdjustNote(''); setError(''); }}>Cancelar</button><button className="fd-primary" type="submit" disabled={saving}>{saving ? 'Registrando…' : 'Registrar ajuste'}</button></div>
      </form>}
    </>}
  </>;
}

export { phoneLabel as customerPhoneLabel };
