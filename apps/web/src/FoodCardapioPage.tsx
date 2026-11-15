import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {FoodOptionalMenuPanel} from './FoodOptionalMenuPanel';
import { ForkKnife, Plus } from '@phosphor-icons/react';
import { FoodHeading, FoodSearch, money } from './FoodDashboardUI';
import { FoodTablesError, getFoodBranches, type FoodBranch } from './food-tables-api.mjs';
import { FoodProductsError, createFoodProduct, getFoodProducts, parseFoodPrice, updateFoodProduct, type FoodProduct, type FoodProductInput } from './food-products-api.mjs';
import { currentFoodData, foodBranchSelection, foodContextKey, foodRequestPayload } from './food-context.mjs';
import { categoryArt, menuCategories } from './FoodPageShared';
import type { CompanyPageProps, MenuResult } from './FoodPageShared';

export function CardapioPage({ company }: CompanyPageProps) {
  const [data, setData] = useState<MenuResult | null>(null); const [branches, setBranches] = useState<FoodBranch[] | null>(null); const [branchId, setBranchId] = useState('');
  const [loading, setLoading] = useState(true); const [revision, setRevision] = useState(0); const [formOpen, setFormOpen] = useState(false); const [saving, setSaving] = useState(false);
  const [name, setName] = useState(''); const [description, setDescription] = useState(''); const [category, setCategory] = useState('Pizzas'); const [price, setPrice] = useState(''); const [filter, setFilter] = useState('Todos'); const [query, setQuery] = useState(''); const [editing, setEditing] = useState<FoodProduct | null>(null);
  const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const request = useRef<{ payload: string; key: string } | null>(null);
  const context = foodContextKey(company, branchId); const activeContext = useRef(context);
  activeContext.current = context;
  const currentData = currentFoodData(data, context, loading);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true);
    async function load() {
      const units = await getFoodBranches(fetch, company, controller.signal);
      if (controller.signal.aborted) return;
      setBranches(units);
      const { selected, changed } = foodBranchSelection(branchId, units);
      if (changed) { setData(null); setFormOpen(false); setEditing(null); setName(''); setDescription(''); setCategory('Pizzas'); setPrice(''); setNotice(''); request.current = null; setBranchId(selected); if (selected) return; }
      if (!selected) { setData(null); setError(''); setLoading(false); return; }
      const result = await getFoodProducts(fetch, company, selected, controller.signal);
      if (!controller.signal.aborted) { setData({ ...result, context: foodContextKey(company, selected) }); setError(''); setLoading(false); }
    }
    void load().catch(reason => {
      if (controller.signal.aborted) return;
      setData(null); setLoading(false);
      setError(reason instanceof FoodProductsError || reason instanceof FoodTablesError ? (reason.status === 401 ? 'Sua sessão expirou. Entre novamente para consultar o cardápio.' : reason.status === 404 ? 'A empresa ou unidade não está disponível para sua conta.' : 'Não foi possível carregar o cardápio. Tente novamente.') : 'Não foi possível carregar o cardápio. Tente novamente.');
    });
    return () => controller.abort();
  }, [company, branchId, revision]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !currentData?.canManage || !branchId) return;
    const priceCents = parseFoodPrice(price);
    if (!name.trim() || priceCents === null) { setError('Informe o nome e um preço válido, como 69,90.'); return; }
    const input: FoodProductInput = { name: name.trim(), description: description.trim(), category, priceCents };
    setSaving(true); setError(''); setNotice('');
    try {
      if (editing) {
        const product = await updateFoodProduct(fetch, company, branchId, editing.id, input);
        if (activeContext.current !== context) return;
        setData(previous => previous?.context === context ? { ...previous, products: previous.products.map(item => item.id === product.id ? product : item) } : previous);
        setName(''); setDescription(''); setPrice(''); setEditing(null); setFormOpen(false);
        setNotice('Produto atualizado.');
        return;
      }
      const payload = foodRequestPayload(context, input);
      if (!request.current || request.current.payload !== payload) request.current = { payload, key: crypto.randomUUID() };
      const result = await createFoodProduct(fetch, company, branchId, input, request.current.key);
      if (activeContext.current !== context) return;
      setData(previous => previous?.context === context ? { ...previous, products: previous.products.some(product => product.id === result.product.id) ? previous.products : [...previous.products, result.product] } : previous);
      setName(''); setDescription(''); setPrice(''); setFormOpen(false); request.current = null;
      setNotice(result.replayed ? 'O cadastro anterior foi confirmado.' : 'Produto cadastrado.');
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
  const cats = ['Todos', ...menuCategories];
  return <><FoodHeading title="Cardápio" description={`Produtos cadastrados em ${company.name}.`}>{branches && branches.length > 1 ? <Label className="fd-real-branch">Unidade<NativeSelect value={branchId} disabled={saving} onChange={event => { setData(null); setFormOpen(false); setEditing(null); setName(''); setDescription(''); setCategory('Pizzas'); setPrice(''); setError(''); setNotice(''); setLoading(true); request.current = null; setBranchId(event.target.value); }}>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</NativeSelect></Label> : branches?.length === 1 ? <Badge className="fd-static-chip" variant="outline">{branches[0].name}</Badge> : null}{currentData?.canManage && <Button className="fd-primary" type="button" onClick={() => { setFormOpen(value => !value); setEditing(null); setName(''); setDescription(''); setCategory('Pizzas'); setPrice(''); setError(''); setNotice(''); }} aria-expanded={formOpen} variant="ghost"><Plus size={17}/> Novo produto</Button>}</FoodHeading>
    {branchId&&currentData?.canManage&&<FoodOptionalMenuPanel key={context} company={company} branchId={branchId} branchName={branches?.find(unit=>unit.id===branchId)?.name??'Unidade'}/>}
    {loading && <section className="fd-panel fd-real-empty" role="status">Carregando cardápio…</section>}
    {error && <div className="fd-real-feedback is-error" role="alert">{error}{!currentData && <Button type="button" className="fd-secondary" onClick={() => { setError(''); setLoading(true); setRevision(value => value + 1); }} variant="ghost">Tentar novamente</Button>}</div>}
    {notice && <p className="fd-real-feedback" role="status">{notice}</p>}
    {!loading && !error && branches?.length === 0 && <section className="fd-panel fd-real-empty"><span className="fd-metric-icon"><ForkKnife size={22}/></span><h2>Nenhuma unidade disponível</h2><p>É necessário ter acesso a uma unidade para consultar o cardápio.</p></section>}
    {formOpen && currentData?.canManage && <form className="fd-panel fd-real-form" onSubmit={event => void submit(event)}><h2>{editing ? `Editar ${editing.name}` : 'Cadastrar produto'}</h2><div><Label>Nome do produto<Input value={name} onChange={event => setName(event.target.value)} required maxLength={100} placeholder="Ex.: Pizza Calabresa" disabled={saving}/></Label><Label>Descrição <span>(opcional)</span><Input value={description} onChange={event => setDescription(event.target.value)} maxLength={120} placeholder="Ex.: Grande · 8 fatias" disabled={saving}/></Label><Label>Categoria<NativeSelect value={category} onChange={event => setCategory(event.target.value)} disabled={saving}>{menuCategories.map(item => <option key={item}>{item}</option>)}</NativeSelect></Label><Label>Preço em reais<Input value={price} onChange={event => setPrice(event.target.value)} required inputMode="decimal" placeholder="Ex.: 69,90" disabled={saving}/></Label></div><div className="fd-real-form-actions"><Button className="fd-secondary" type="button" disabled={saving} onClick={() => { setFormOpen(false); setEditing(null); setName(''); setDescription(''); setPrice(''); setError(''); }} variant="ghost">Cancelar</Button><Button className="fd-primary" type="submit" disabled={saving} variant="ghost">{saving ? 'Salvando…' : editing ? 'Salvar alterações' : 'Salvar produto'}</Button></div></form>}
    {currentData && <>
      <div className="fd-tabs-row"><div className="fd-tabs">{cats.map(item => <Button type="button" key={item} className={filter === item ? 'is-active' : ''} aria-pressed={filter === item} onClick={() => setFilter(item)} variant="ghost">{item}</Button>)}</div></div><FoodSearch value={query} onChange={setQuery} placeholder="Buscar produto no cardápio..."/>
      <p className="fd-real-summary"><strong>{currentData.products.length} {currentData.products.length === 1 ? 'produto cadastrado' : 'produtos cadastrados'}</strong><span>O vínculo com o estoque chega em uma próxima etapa.</span></p>
      {visible.length ? <div className="fd-product-grid">{visible.map(product => <article className="fd-product-card fd-real-product" key={product.id}><img className="fd-product-image is-large" src={categoryArt[product.category] ?? categoryArt.Outros} alt="" loading="lazy"/><strong>{product.name}</strong><span>{product.description || product.category}</span><div><b>{money(product.priceCents)}</b><small>{product.category}</small></div>{currentData.canManage && <Button type="button" className="fd-secondary fd-mini fd-product-edit" onClick={() => { setEditing(product); setName(product.name); setDescription(product.description); setCategory(product.category); setPrice((product.priceCents / 100).toFixed(2).replace('.', ',')); setFormOpen(true); setError(''); setNotice(''); window.scrollTo({ top: 0, behavior: 'smooth' }); }} variant="ghost">Editar</Button>}</article>)}</div> : <section className="fd-panel fd-real-empty"><span className="fd-metric-icon"><ForkKnife size={22}/></span><h2>{currentData.products.length ? 'Nenhum produto encontrado' : 'Nenhum produto cadastrado'}</h2><p>{currentData.products.length ? 'Tente outra busca ou categoria.' : currentData.canManage ? 'Cadastre os produtos da sua unidade para organizar o cardápio.' : 'O cadastro de produtos depende da permissão de gerenciamento.'}</p></section>}
    </>}
  </>;
}
