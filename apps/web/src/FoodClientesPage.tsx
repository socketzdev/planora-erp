import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Plus, UsersThree, X } from '@phosphor-icons/react';
import { FoodHeading, FoodSearch } from './FoodDashboardUI';
import { currentFoodData, foodContextKey, foodRequestPayload } from './food-context.mjs';
import { FoodCustomersError, createFoodCustomer, getFoodCustomers, updateFoodCustomer, validateCustomerInput, type FoodCustomer } from './food-customers-api.mjs';
import { useBranches, BranchPicker, type CompanyPageProps } from './FoodPeopleShared';

type CustomersResult = { context: string; customers: FoodCustomer[]; canManage: boolean };
const phoneLabel = (phone: string) => phone.length === 11 ? `(${phone.slice(0, 2)}) ${phone.slice(2, 7)}-${phone.slice(7)}` : phone.length === 10 ? `(${phone.slice(0, 2)}) ${phone.slice(2, 6)}-${phone.slice(6)}` : phone;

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

export { phoneLabel as customerPhoneLabel };
