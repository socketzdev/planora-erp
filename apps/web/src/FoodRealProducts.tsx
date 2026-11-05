import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ForkKnife, Plus } from '@phosphor-icons/react';
import { FoodHeading, FoodSearch } from './FoodDashboardUI';
import type { FoodCompany } from './food-company-access.mjs';
import { FoodTablesError, getFoodBranches, type FoodBranch } from './food-tables-api.mjs';
import { createFoodProduct, FoodProductsError, getFoodProducts, parseFoodPrice, type FoodProduct, type FoodProductInput } from './food-products-api.mjs';
import { currentFoodData, foodBranchSelection, foodContextKey, foodRequestPayload } from './food-context.mjs';

type Result = { context: string; products: FoodProduct[]; canManage: boolean };
const categories = ['Pizzas', 'Lanches', 'Porções', 'Bebidas', 'Sobremesas', 'Outros'];
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function FoodRealProducts({ company }: { company: FoodCompany }) {
  const [data, setData] = useState<Result | null>(null), [branches, setBranches] = useState<FoodBranch[] | null>(null), [branchId, setBranchId] = useState('');
  const [loading, setLoading] = useState(true), [revision, setRevision] = useState(0), [formOpen, setFormOpen] = useState(false), [saving, setSaving] = useState(false);
  const [name, setName] = useState(''), [description, setDescription] = useState(''), [category, setCategory] = useState('Pizzas'), [price, setPrice] = useState(''), [filter, setFilter] = useState('Todos'), [query, setQuery] = useState('');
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
      if (changed) { setData(null); setFormOpen(false); setName(''); setDescription(''); setCategory('Pizzas'); setPrice(''); setNotice(''); request.current = null; setBranchId(selected); if (selected) return; }
      if (!selected) { setData(null); setError(''); setLoading(false); return; }
      const result = await getFoodProducts(fetch, company, selected, controller.signal);
      if (!controller.signal.aborted) { setData({ ...result, context: foodContextKey(company, selected) }); setError(''); setLoading(false); }
    }
    void load().catch(reason => {
      if (controller.signal.aborted) return;
      setData(null); setLoading(false);
      const status = reason instanceof FoodProductsError || reason instanceof FoodTablesError ? reason.status : 0;
      setError(status === 401 ? 'Sua sessão expirou. Entre novamente para consultar o cardápio.' : status === 404 ? 'A empresa ou unidade não está disponível para sua conta.' : 'Não foi possível carregar o cardápio. Tente novamente.');
    });
    return () => controller.abort();
  }, [company, branchId, revision]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !currentData?.canManage || !branchId) return;
    const priceCents = parseFoodPrice(price);
    if (!name.trim() || priceCents === null) { setError('Informe o nome e um preço válido, como 69,90.'); return; }
    const input: FoodProductInput = { name: name.trim(), description: description.trim(), category, priceCents };
    const payload = foodRequestPayload(context, input);
    if (!request.current || request.current.payload !== payload) request.current = { payload, key: crypto.randomUUID() };
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await createFoodProduct(fetch, company, branchId, input, request.current.key);
      if (activeContext.current !== context) return;
      setData(previous => previous?.context === context ? { ...previous, products: previous.products.some(product => product.id === result.product.id) ? previous.products : [...previous.products, result.product] } : previous);
      setName(''); setDescription(''); setPrice(''); setFilter('Todos'); setQuery(''); setFormOpen(false); request.current = null;
      setNotice(result.replayed ? 'O cadastro anterior foi confirmado.' : 'Produto cadastrado.');
      setRevision(value => value + 1);
    } catch (reason) {
      if (activeContext.current !== context) return;
      if (reason instanceof FoodProductsError && reason.status === 401) { setData(null); setFormOpen(false); setError('Sua sessão expirou. Entre novamente para consultar o cardápio.'); }
      else if (reason instanceof FoodProductsError && reason.status === 404) { setData(null); setFormOpen(false); setError('A empresa ou unidade não está disponível para sua conta.'); }
      else if (reason instanceof FoodProductsError && reason.status === 403) { setData(previous => previous ? { ...previous, canManage: false } : null); setFormOpen(false); setError('Sua permissão de cadastro foi alterada.'); }
      else if (reason instanceof FoodProductsError && reason.code === 'PRODUCT_CONFLICT') setError('Já existe um produto com esse nome nesta unidade.');
      else if (reason instanceof FoodProductsError && reason.code === 'IDEMPOTENCY_CONFLICT') setError('Esta tentativa já foi usada para outro cadastro.');
      else setError('Não foi possível confirmar o cadastro. Tente novamente com os mesmos dados.');
    } finally { setSaving(false); }
  }

  const visible = currentData?.products.filter(product => (filter === 'Todos' || product.category === filter) && `${product.name} ${product.description}`.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR'))) ?? [];
  return <><FoodHeading title="Cardápio" description={`Produtos cadastrados em ${company.name}.`}>{branches && branches.length > 1 ? <label className="fd-real-branch">Unidade<select value={branchId} disabled={saving} onChange={event => { setData(null); setFormOpen(false); setName(''); setDescription(''); setCategory('Pizzas'); setPrice(''); setError(''); setNotice(''); setLoading(true); request.current = null; setBranchId(event.target.value); }}>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label> : branches?.length === 1 ? <span className="fd-static-chip">{branches[0].name}</span> : null}{currentData?.canManage && <button className="fd-primary" type="button" onClick={() => { setFormOpen(value => !value); setError(''); setNotice(''); }} aria-expanded={formOpen}><Plus size={17}/> Novo produto</button>}</FoodHeading>
    {loading && <section className="fd-panel fd-real-empty" role="status">Carregando cardápio…</section>}
    {error && <div className="fd-real-feedback is-error" role="alert">{error}{!currentData && <button type="button" className="fd-secondary" onClick={() => { setError(''); setLoading(true); setRevision(value => value + 1); }}>Tentar novamente</button>}</div>}
    {notice && <p className="fd-real-feedback" role="status">{notice}</p>}
    {!loading && !error && branches?.length === 0 && <section className="fd-panel fd-real-empty"><span className="fd-metric-icon"><ForkKnife size={22}/></span><h2>Nenhuma unidade disponível</h2><p>É necessário ter acesso a uma unidade para consultar o cardápio.</p></section>}
    {formOpen && currentData?.canManage && <form className="fd-panel fd-real-form" onSubmit={event => void submit(event)}><h2>Cadastrar produto</h2><div><label>Nome do produto<input value={name} onChange={event => setName(event.target.value)} required maxLength={100} placeholder="Ex.: Pizza Calabresa" disabled={saving}/></label><label>Descrição <span>(opcional)</span><input value={description} onChange={event => setDescription(event.target.value)} maxLength={120} placeholder="Ex.: Grande · 8 fatias" disabled={saving}/></label><label>Categoria<select value={category} onChange={event => setCategory(event.target.value)} disabled={saving}>{categories.map(item => <option key={item}>{item}</option>)}</select></label><label>Preço em reais<input value={price} onChange={event => setPrice(event.target.value)} required inputMode="decimal" placeholder="Ex.: 69,90" disabled={saving}/></label></div><div className="fd-real-form-actions"><button className="fd-secondary" type="button" disabled={saving} onClick={() => setFormOpen(false)}>Cancelar</button><button className="fd-primary" type="submit" disabled={saving}>{saving ? 'Salvando…' : 'Salvar produto'}</button></div></form>}
    {currentData && <><div className="fd-tabs-row"><div className="fd-tabs">{['Todos', ...categories].map(item => <button type="button" key={item} className={filter === item ? 'is-active' : ''} aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>)}</div></div><FoodSearch value={query} onChange={setQuery} placeholder="Buscar produto no cardápio..."/><div className="fd-real-summary"><strong>{currentData.products.length} {currentData.products.length === 1 ? 'produto cadastrado' : 'produtos cadastrados'}</strong><span>Pedidos e estoque serão conectados em outra etapa.</span></div>{visible.length ? <div className="fd-product-grid">{visible.map(product => <article className="fd-product-card fd-real-product" key={product.id}><div className="fd-real-product-art"><ForkKnife size={30}/></div><strong>{product.name}</strong><span>{product.description || product.category}</span><div><b>{currency.format(product.priceCents / 100)}</b><small>{product.category}</small></div></article>)}</div> : <section className="fd-panel fd-real-empty"><span className="fd-metric-icon"><ForkKnife size={22}/></span><h2>{currentData.products.length ? 'Nenhum produto encontrado' : 'Nenhum produto cadastrado'}</h2><p>{currentData.products.length ? 'Tente outra busca ou categoria.' : currentData.canManage ? 'Cadastre os produtos da sua unidade para organizar o cardápio.' : 'O cadastro de produtos depende da permissão de gerenciamento.'}</p></section>}</>}
  </>;
}
