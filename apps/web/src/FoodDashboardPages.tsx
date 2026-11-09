import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowsLeftRight, ChartBar, ChartLineUp, CreditCard, Desk as Table, DotsThree, ForkKnife, MagnifyingGlass, Plus, Printer, ShoppingCart, SquaresFour, ListBullets, UsersThree, X, CheckCircle, Clock } from '@phosphor-icons/react';
import { FoodHeading, FoodMetric, FoodSearch, money } from './FoodDashboardUI';
import { PaymentsByMethod, RecentOrders, SalesChart, TopProducts } from './FoodOperationsPages';
import { getFoodOrders, getFoodReports, type FoodOrder } from './food-insights-api.mjs';
import type { FoodCompany } from './food-company-access.mjs';
import { FoodTablesError, createFoodTable, getFoodTables, getFoodBranches, getFoodSummary, type FoodBranch, type FoodTable } from './food-tables-api.mjs';
import { FoodSessionError, getFoodSession, openFoodSession, addSessionItem, setSessionFeeWaiver, updateSessionItem, removeSessionItem, sendSessionItems, advanceSessionItem, getKitchen, type FoodSession, type FoodSessionItem, type FoodKitchenItem } from './food-session-api.mjs';
import { PayPanel, TransferPanel, SplitPanel, DonePanel } from './FoodServiceActions';
import { FoodProductsError, createFoodProduct, getFoodProducts, parseFoodPrice, updateFoodProduct, type FoodProduct, type FoodProductInput } from './food-products-api.mjs';
import { currentFoodData, foodBranchSelection, foodContextKey, foodRequestPayload } from './food-context.mjs';

type CompanyPageProps = { company: FoodCompany };
type TableResult = { context: string; tables: FoodTable[]; canManage: boolean };
type MenuResult = { context: string; products: FoodProduct[]; canManage: boolean };
type SessionLoad = { context: string; tableId: string; session: FoodSession | null };
const categoryArt: Record<string, string> = { Pizzas: '/images/food/pizza-calabresa.webp', Lanches: '/images/food/hamburguer.webp', 'Porções': '/images/food/batatas.webp', Bebidas: '/images/food/refrigerante.webp', Sobremesas: '/images/food/pizza-margherita.webp', Outros: '/images/food/pizza-queijos.webp' };
const menuCategories = ['Pizzas', 'Lanches', 'Porções', 'Bebidas', 'Sobremesas', 'Outros'];
const tableStateLabel: Record<FoodTable['status'], string> = { free: 'Livre', occupied: 'Ocupada', awaiting_bill: 'Aguardando conta', cleaning: 'Em limpeza', blocked: 'Bloqueada' };
const itemStateLabel: Record<FoodSessionItem['state'], string> = { draft: 'Rascunho', sent: 'Enviado', preparing: 'Em preparo', ready: 'Pronto', delivered: 'Entregue', cancelled: 'Cancelado' };
const byFirst = <T extends { area?: string; category?: string }>(items: T[], key: 'area' | 'category') => {
  const seen = new Set<string>(); const out: string[] = [];
  for (const item of items) { const value = item[key]; if (value && !seen.has(value)) { seen.add(value); out.push(value); } }
  return out;
};
const activeItemsSafe = (s: FoodSession | null): FoodSessionItem[] => s?.items.filter(item => item.state !== 'cancelled') ?? [];
const elapsedMinutes = (iso: string, now: number) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
const clockTime = (iso: string) => new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const eventText: Record<string, (details: Record<string, unknown>) => string> = {
  opened: () => 'Atendimento iniciado',
  item_added: details => `Item adicionado${typeof details.quantity === 'number' ? ` (quantidade: ${details.quantity})` : ''}`,
  item_updated: details => `Item atualizado${typeof details.quantity === 'number' ? ` para ${details.quantity}` : ''}`,
  item_removed: () => 'Item removido',
  items_sent: details => `Pedido enviado à cozinha${typeof details.sent === 'number' ? ` (${details.sent} ${details.sent === 1 ? 'item' : 'itens'})` : ''}`,
  item_preparing: () => 'Item em preparo',
  item_ready: () => 'Item pronto para servir',
  item_delivered: () => 'Item entregue à mesa',
  item_cancelled: () => 'Item cancelado',
  bill_requested: () => 'Conta solicitada',
  fee_waived: details => `Taxa de serviço removida${typeof details.feeCents === 'number' ? ` (${money(details.feeCents)})` : ''}`,
  fee_restored: () => 'Taxa de serviço restaurada',
};
const eventLine = (event: FoodSession['events'][number]) => (eventText[event.event] ?? (() => 'Movimentação registrada'))(event.details ?? {});

export function OverviewPage({ company }: CompanyPageProps) {
  const [summary, setSummary] = useState<{ occupied: number; awaitingBill: number; todayRevenueCents: number; todayOrders: number; todayTicketCents: number } | null>(null);
  const [report, setReport] = useState<Awaited<ReturnType<typeof getFoodReports>> | null>(null);
  const [orders, setOrders] = useState<FoodOrder[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    Promise.all([
      getFoodSummary(fetch, company, controller.signal),
      getFoodReports(fetch, company, 7, controller.signal),
      getFoodOrders(fetch, company, 5, controller.signal),
    ]).then(([nextSummary, nextReport, nextOrders]) => {
      if (controller.signal.aborted) return;
      setSummary(nextSummary); setReport(nextReport); setOrders(nextOrders); setLoading(false);
    }).catch(() => { if (!controller.signal.aborted) { setSummary(null); setReport(null); setOrders(null); setLoading(false); } });
    return () => controller.abort();
  }, [company, revision]);
  const occupied = summary ? String(summary.occupied) : '—';
  const awaiting = summary ? String(summary.awaitingBill) : '—';
  return <>
    <FoodHeading title="Visão geral" description={`Acompanhe as informações de ${company.name}.`}><button type="button" className="fd-secondary" onClick={() => setRevision(value => value + 1)} disabled={loading}>Atualizar</button></FoodHeading>
    {!summary && !loading && <div className="fd-real-feedback is-error" role="alert">Não foi possível carregar os indicadores.<button type="button" className="fd-secondary" onClick={() => setRevision(value => value + 1)}>Tentar novamente</button></div>}
    <div className="fd-metric-grid">
      <FoodMetric icon={<ChartLineUp/>} label="Faturamento hoje" value={summary ? money(summary.todayRevenueCents) : '—'} detail={summary ? <small className="fd-metric-detail">pagamentos confirmados no caixa</small> : undefined}/>
      <FoodMetric icon={<ShoppingCart/>} label="Pedidos hoje" value={summary ? String(summary.todayOrders) : '—'}/>
      <FoodMetric icon={<ChartBar/>} label="Ticket médio" value={summary ? money(summary.todayTicketCents) : '—'}/>
      <FoodMetric icon={<Table/>} label="Mesas ocupadas" value={occupied} detail={summary ? <small className="fd-metric-detail">{summary.awaitingBill} {summary.awaitingBill === 1 ? 'mesa aguarda' : 'mesas aguardam'} conta</small> : <small className="fd-metric-detail">sem dados</small>}/>
    </div>
    <div className="fd-overview-charts">
      <section className="fd-panel fd-chart-panel"><div className="fd-panel-heading"><h2><span className="fd-panel-icon"><ChartBar size={18}/></span>Faturamento dos últimos 7 dias</h2></div>{report && report.totals.orders > 0 ? <SalesChart series={report.series}/> : <div className="fd-company-placeholder is-chart"><span>{loading ? 'Carregando…' : 'Nenhuma venda registrada nos últimos 7 dias.'}</span></div>}</section>
      <section className="fd-panel fd-channel-panel"><div className="fd-panel-heading"><h2><span className="fd-panel-icon"><ChartLineUp size={18}/></span>Formas de pagamento</h2></div>{report ? <PaymentsByMethod methods={report.methods}/> : <p className="fd-inline-empty">{loading ? 'Carregando…' : 'Sem dados.'}</p>}</section>
    </div>
    <div className="fd-overview-bottom">
      <section className="fd-panel"><div className="fd-panel-heading"><h2><span className="fd-panel-icon"><ShoppingCart size={18}/></span>Pedidos recentes</h2></div><RecentOrders orders={orders ?? []} loading={loading}/></section>
      <section className="fd-panel"><div className="fd-panel-heading"><h2><span className="fd-panel-icon"><ForkKnife size={18}/></span>Produtos mais vendidos</h2></div>{report ? <TopProducts products={report.topProducts}/> : <p className="fd-inline-empty">{loading ? 'Carregando…' : 'Sem dados.'}</p>}</section>
      <section className="fd-panel"><div className="fd-panel-heading"><h2><span className="fd-panel-icon"><ChartBar size={18}/></span>Resumo dos 7 dias</h2></div>{report ? <ul className="fd-inset-list"><li className="fd-inset-row"><div className="fd-inset-main"><strong>Faturamento</strong><small>{report.totals.orders} pedidos pagos</small></div><div className="fd-inset-side"><b>{money(report.totals.revenueCents)}</b></div></li><li className="fd-inset-row"><div className="fd-inset-main"><strong>Ticket médio</strong><small>por pedido pago</small></div><div className="fd-inset-side"><b>{money(report.totals.ticketCents)}</b></div></li><li className="fd-inset-row"><div className="fd-inset-main"><strong>Mesas aguardando conta</strong><small>neste momento</small></div><div className="fd-inset-side"><b>{awaiting}</b></div></li></ul> : <p className="fd-inline-empty">{loading ? 'Carregando…' : 'Sem dados.'}</p>}</section>
    </div>
  </>;
}

function ItemLine({ item, canManage, busy, onQuantity, onNotes, onRemove, onDelivered, onCancel }: { item: FoodSessionItem; canManage: boolean; busy: string | null; onQuantity: (id: string, quantity: number) => void; onNotes: (id: string, notes: string) => void; onRemove: (id: string) => void; onDelivered: (id: string) => void; onCancel: (id: string) => void }) {
  const editable = item.state === 'draft' && canManage && busy === null;
  return <li className={`fd-order-item is-${item.state}`}><img className="fd-item-art" src={categoryArt[item.category ?? 'Outros'] ?? categoryArt.Outros} alt="" loading="lazy"/><div className="fd-order-item-main"><div className="fd-order-item-title"><strong>{item.name}</strong><span className={`fd-item-badge is-${item.state}`}>{itemStateLabel[item.state]}</span></div><small>{money(item.unitPriceCents)} cada</small>{editable && <label className="fd-item-notes"><span className="fd-sr">Observação do item</span><input defaultValue={item.notes} maxLength={200} placeholder="Observação (ex.: sem cebola)" onBlur={event => { const value = event.target.value.trim(); if (value !== item.notes) onNotes(item.id, value); }}/></label>}{!editable && item.notes && <small className="fd-item-notes-static">Obs.: {item.notes}</small>}</div>
    <div className="fd-order-item-side"><div className="fd-qty">{editable ? <><button type="button" aria-label="Diminuir quantidade" disabled={item.quantity <= 1} onClick={() => onQuantity(item.id, item.quantity - 1)}>−</button><strong>{item.quantity}</strong><button type="button" aria-label="Aumentar quantidade" disabled={item.quantity >= 99} onClick={() => onQuantity(item.id, item.quantity + 1)}>+</button></> : <strong>{item.quantity}×</strong>}</div>
      <b>{money(item.unitPriceCents * item.quantity)}</b>
      {editable && <button type="button" className="fd-icon-action" aria-label="Remover item" onClick={() => onRemove(item.id)}><X size={16}/></button>}
      {canManage && busy === null && item.state === 'ready' && <button type="button" className="fd-secondary fd-mini" onClick={() => onDelivered(item.id)}>Entregue</button>}
      {canManage && busy === null && (item.state === 'draft' || item.state === 'sent' || item.state === 'preparing') && <button type="button" className="fd-icon-action is-danger" aria-label="Cancelar item" onClick={() => onCancel(item.id)}><X size={16}/></button>}
    </div></li>;
}

// Retotalização da comanda no cliente: meio centavo para cima (mesma regra da migração 0053).
function retotalFees(session: FoodSession, itemDelta: number) {
  const itemCents = session.itemCents + itemDelta;
  const feeCents = session.feeWaived ? 0 : Math.floor((itemCents * session.serviceFeePercent + 50) / 100);
  return { itemCents, feeCents, totalCents: itemCents + feeCents };
}

export function MesasPage({ company }: CompanyPageProps) {
  const [data, setData] = useState<TableResult | null>(null); const [branches, setBranches] = useState<FoodBranch[] | null>(null); const [branchId, setBranchId] = useState('');
  const [loading, setLoading] = useState(true); const [revision, setRevision] = useState(0); const [formOpen, setFormOpen] = useState(false); const [saving, setSaving] = useState(false); const silentRef = useRef(false);
  const refreshSilent = () => { silentRef.current = true; setRevision(value => value + 1); };
  const [selected, setSelected] = useState<FoodTable | null>(null); const [tab, setTab] = useState('Todas'); const [view, setView] = useState('grade'); const [showDetail, setShowDetail] = useState(false);
  const [detailTab, setDetailTab] = useState<'pedido' | 'clientes' | 'detalhes'>('pedido');
  const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [name, setName] = useState(''); const [area, setArea] = useState(''); const [capacity, setCapacity] = useState('');
  const [partySize, setPartySize] = useState(''); const [openingNotes, setOpeningNotes] = useState('');
  const [sessionLoad, setSessionLoad] = useState<SessionLoad | null>(null); const [sessionError, setSessionError] = useState(''); const [sessionBusy, setSessionBusy] = useState<string | null>(null);
  const [catalogOpen, setCatalogOpen] = useState(false); const [catalogQuery, setCatalogQuery] = useState(''); const [catalogCategory, setCatalogCategory] = useState('Todos'); const [catalog, setCatalog] = useState<{ context: string; products: FoodProduct[] } | null>(null); const [catalogLoading, setCatalogLoading] = useState(false); const [catalogError, setCatalogError] = useState('');
  const [mobileSearch, setMobileSearch] = useState(false); const [mobileQuery, setMobileQuery] = useState(''); const [orderFilter, setOrderFilter] = useState<'Todos' | string>('Todos'); const [flow, setFlow] = useState<null | 'pay' | 'transfer' | 'split' | 'done'>(null); const [doneMsg, setDoneMsg] = useState('');
  const request = useRef<{ payload: string; key: string } | null>(null); const sessionRequest = useRef<{ payload: string; key: string } | null>(null);
  const detail = useRef<HTMLElement>(null); const closeDetail = useRef<HTMLButtonElement>(null); const trigger = useRef<HTMLButtonElement>(null);
  const context = foodContextKey(company, branchId); const activeContext = useRef(context);
  activeContext.current = context;
  const currentData = currentFoodData(data, context, loading);
  const session = sessionLoad?.context === context && sessionLoad.tableId === selected?.id ? sessionLoad.session : null;
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) refreshSilent(); }, 5000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const silent = silentRef.current;
    silentRef.current = false;
    if (!silent) setLoading(true);
    async function load() {
      const units = await getFoodBranches(fetch, company, controller.signal);
      if (controller.signal.aborted) return;
      setBranches(units);
      const { selected, changed } = foodBranchSelection(branchId, units);
      if (changed) { setData(null); setFormOpen(false); setSelected(null); setName(''); setArea(''); setCapacity(''); setNotice(''); request.current = null; setBranchId(selected); if (selected) return; }
      if (!selected) { setData(null); setError(''); if (!silent) setLoading(false); return; }
      const result = await getFoodTables(fetch, company, selected, controller.signal);
      if (!controller.signal.aborted) { setData({ ...result, context: foodContextKey(company, selected) }); setError(''); if (!silent) setLoading(false); }
    }
    void load().catch(reason => {
      if (controller.signal.aborted) return;
      const message = reason instanceof FoodTablesError && reason.status === 401 ? 'Sua sessão expirou. Entre novamente para consultar as mesas.' : reason instanceof FoodTablesError && reason.status === 404 ? 'A empresa ou unidade não está disponível para sua conta.' : 'Não foi possível carregar as mesas. Tente novamente.';
      if (silent) { setError(message); return; }
      setData(null); setLoading(false); setError(message);
    });
    return () => controller.abort();
  }, [company, branchId, revision]);
  useEffect(() => {
    if (!selected) { setSessionLoad(null); setSessionError(''); return; }
    const controller = new AbortController();
    if (selected.status === 'free') { setSessionLoad({ context, tableId: selected.id, session: null }); return () => controller.abort(); }
    setSessionError('');
    getFoodSession(fetch, company, branchId, selected.id, controller.signal)
      .then(result => { if (!controller.signal.aborted) setSessionLoad({ context, tableId: selected.id, session: result.session }); })
      .catch(reason => {
        if (controller.signal.aborted) return;
        setSessionLoad({ context, tableId: selected.id, session: null });
        setSessionError(reason instanceof FoodSessionError && reason.status === 401 ? 'Sua sessão expirou. Entre novamente.' : 'Não foi possível carregar o atendimento. Tente novamente.');
      });
    return () => controller.abort();
  }, [company, branchId, context, selected, revision]);
  useEffect(() => {
    if (!showDetail) return;
    const previousOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; closeDetail.current?.focus();
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setShowDetail(false); return; }
      if (event.key !== 'Tab') return;
      const controls = Array.from(detail.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]') ?? []);
      if (!controls.length) return;
      if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls[controls.length - 1].focus(); }
      else if (!event.shiftKey && document.activeElement === controls[controls.length - 1]) { event.preventDefault(); controls[0].focus(); }
    };
    window.addEventListener('keydown', handle); return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', handle); trigger.current?.focus(); };
  }, [showDetail]);
  useEffect(() => { if (currentData && selected && !currentData.tables.some(table => table.id === selected.id)) setSelected(null); }, [currentData, selected]);
  useEffect(() => { setDetailTab('pedido'); setCatalogOpen(false); setCatalogQuery(''); setCatalogCategory('Todos'); setSessionError(''); setPartySize(''); setOpeningNotes(''); }, [selected?.id]);
  // Ordem natural por nome (Mesa 02 antes de Mesa 10), independente do UUID da API.
  const tables = [...(currentData?.tables ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' }) || a.area.localeCompare(b.area, 'pt-BR'));
  const areas = byFirst(tables, 'area');
  const areasWithAll = ['Todas', ...areas];
  const activeArea = tab === 'Todas' ? 'Todas' : (areas.includes(tab) ? tab : 'Todas');
  const searched = mobileQuery.trim() ? tables.filter(item => `${item.name} ${item.area}`.toLocaleLowerCase('pt-BR').includes(mobileQuery.toLocaleLowerCase('pt-BR'))) : activeArea === 'Todas' ? tables : tables.filter(item => item.area === activeArea);
  const visible = searched;
  const categoriesInItems = Array.from(new Set(activeItemsSafe(session).map(item => item.category ?? 'Outros')));
  const selectedFresh = selected && currentData ? currentData.tables.find(table => table.id === selected.id) ?? selected : selected;
  const openSession = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sessionBusy !== null || !selectedFresh || !branchId || !currentData?.canManage) return;
    const size = partySize.trim() ? Number(partySize) : null;
    if (size !== null && (!Number.isInteger(size) || size < 1 || size > 30)) { setSessionError('Informe um número de pessoas entre 1 e 30.'); return; }
    const input = { partySize: size, notes: openingNotes.trim() };
    const payload = foodRequestPayload(context, input);
    if (!sessionRequest.current || sessionRequest.current.payload !== payload) sessionRequest.current = { payload, key: crypto.randomUUID() };
    setSessionBusy('open'); setSessionError(''); setNotice('');
    try {
      const result = await openFoodSession(fetch, company, branchId, selectedFresh.id, input, sessionRequest.current.key);
      if (activeContext.current !== context) return;
      setSessionLoad({ context, tableId: selectedFresh.id, session: { id: result.session.id, state: result.session.state as FoodSession['state'], openedAt: result.session.openedAt, partySize: result.session.partySize, notes: result.session.notes, openedBy: '', items: [], itemCents: 0, feeCents: 0, serviceFeePercent: 0, feeWaived: false, totalCents: 0, itemCount: 0, quantity: 0, events: [] } });
      setNotice(result.replayed ? 'Atendimento já confirmado para esta tentativa.' : `Atendimento iniciado em ${selectedFresh.name}.`);
      sessionRequest.current = null;
      setPartySize(''); setOpeningNotes('');
      refreshSilent();
    } catch (reason) {
      if (activeContext.current !== context) return;
      if (reason instanceof FoodSessionError && reason.status === 401) { setData(null); setSessionLoad(null); setSessionError('Sua sessão expirou. Entre novamente para abrir o atendimento.'); }
      else if (reason instanceof FoodSessionError && reason.status === 403) setSessionError('Sua permissão de atendimento foi alterada.');
      else if (reason instanceof FoodSessionError && reason.code === 'TABLE_UNAVAILABLE') { setSessionError('Esta mesa não está livre. Atualizando a situação…'); refreshSilent(); }
      else if (reason instanceof FoodSessionError && reason.code === 'IDEMPOTENCY_CONFLICT') setSessionError('Esta tentativa já foi usada para outro atendimento.');
      else setSessionError('Não foi possível iniciar o atendimento. Tente novamente.');
    } finally { setSessionBusy(null); }
  };
  const addItem = async (product: FoodProduct) => {
    if (sessionBusy !== null || !session || !selectedFresh || !branchId || !currentData?.canManage) return;
    setSessionBusy(`add:${product.id}`); setSessionError('');
    const key = crypto.randomUUID();
    try {
      const result = await addSessionItem(fetch, company, branchId, selectedFresh.id, { productId: product.id, quantity: 1, notes: '' }, key);
      if (activeContext.current !== context) return;
      setSessionLoad(previous => previous?.context === context && previous.session ? { ...previous, session: { ...previous.session, items: [...previous.session.items.filter(item => item.id !== result.item.id), result.item], ...retotalFees(previous.session, result.item.unitPriceCents * result.item.quantity), itemCount: previous.session.itemCount + 1, quantity: previous.session.quantity + 1 } } : previous);
      refreshSilent();
    } catch (reason) {
      if (activeContext.current !== context) return;
      setSessionError(reason instanceof FoodSessionError && reason.status === 401 ? 'Sua sessão expirou. Entre novamente.' : reason instanceof FoodSessionError && reason.code === 'SESSION_CLOSED' ? 'O atendimento não está mais aberto. Atualizando…' : 'Não foi possível adicionar o item. Tente novamente.');
      if (reason instanceof FoodSessionError && reason.code === 'SESSION_CLOSED') refreshSilent();
    } finally { setSessionBusy(null); }
  };
  const updateItem = async (itemId: string, patch: { quantity?: number; notes?: string }) => {
    if (sessionBusy !== null || !session || !selectedFresh || !currentData?.canManage) return;
    const item = session.items.find(entry => entry.id === itemId);
    if (!item) return;
    setSessionBusy(`update:${itemId}`); setSessionError('');
    try {
      await updateSessionItem(fetch, company, branchId, selectedFresh.id, itemId, patch);
      if (activeContext.current !== context) return;
      setSessionLoad(previous => previous?.session ? { ...previous, session: { ...previous.session,
        items: previous.session.items.map(entry => entry.id === itemId ? { ...entry, ...patch } : entry),
        ...retotalFees(previous.session, patch.quantity !== undefined ? (patch.quantity - item.quantity) * item.unitPriceCents : 0),
        quantity: previous.session.quantity + (patch.quantity !== undefined ? patch.quantity - item.quantity : 0) } } : previous);
      refreshSilent();
    } catch (reason) { if (activeContext.current !== context) return; setSessionError(reason instanceof FoodSessionError && reason.status === 401 ? 'Sua sessão expirou. Entre novamente.' : 'Não foi possível concluir a alteração. Atualizando…'); refreshSilent(); } finally { setSessionBusy(null); }
  };
  const removeItem = async (itemId: string) => {
    if (sessionBusy !== null || !session || !selectedFresh || !currentData?.canManage) return;
    const item = session.items.find(entry => entry.id === itemId);
    if (!item) return;
    setSessionBusy(`remove:${itemId}`); setSessionError('');
    try {
      await removeSessionItem(fetch, company, branchId, selectedFresh.id, itemId);
      if (activeContext.current !== context) return;
      setSessionLoad(previous => previous?.session ? { ...previous, session: { ...previous.session,
        items: previous.session.items.filter(entry => entry.id !== itemId),
        ...retotalFees(previous.session, -(item.unitPriceCents * item.quantity)),
        itemCount: previous.session.itemCount - 1,
        quantity: previous.session.quantity - item.quantity } } : previous);
      refreshSilent();
    } catch { if (activeContext.current !== context) return; setSessionError('Não foi possível remover o item. Atualizando…'); refreshSilent(); } finally { setSessionBusy(null); }
  };
  const advanceItem = async (itemId: string, action: 'delivered' | 'cancelled') => {
    if (sessionBusy !== null || !session || !selectedFresh || !currentData?.canManage) return;
    setSessionBusy(`${action}:${itemId}`); setSessionError('');
    try {
      await advanceSessionItem(fetch, company, branchId, selectedFresh.id, itemId, action);
      refreshSilent();
    } catch { if (activeContext.current !== context) return; setSessionError('Não foi possível atualizar o item. Atualizando…'); refreshSilent(); } finally { setSessionBusy(null); }
  };
  const sendToKitchen = async () => {
    if (sessionBusy !== null || !session || !selectedFresh || !currentData?.canManage) return;
    setSessionBusy('send'); setSessionError('');
    try { await sendSessionItems(fetch, company, branchId, selectedFresh.id); refreshSilent(); }
    catch (reason) { if (activeContext.current === context) setSessionError(reason instanceof FoodSessionError && reason.status === 401 ? 'Sua sessão expirou. Entre novamente.' : 'Não foi possível enviar à cozinha. Tente novamente.'); }
    finally { setSessionBusy(null); }
  };
  const toggleFee = async () => {
    if (sessionBusy !== null || !session || !selectedFresh || !currentData?.canManage) return;
    setSessionBusy('fee'); setSessionError('');
    try {
      const result = await setSessionFeeWaiver(fetch, company, branchId, selectedFresh.id, !session.feeWaived);
      if (activeContext.current !== context) return;
      setSessionLoad(previous => previous?.context === context && previous.session ? { ...previous, session: { ...previous.session, feeWaived: result.feeWaived, ...retotalFees({ ...previous.session, feeWaived: result.feeWaived }, 0) } } : previous);
      setNotice(result.feeWaived ? 'Taxa de serviço removida desta conta.' : 'Taxa de serviço incluída novamente.');
      refreshSilent();
    } catch (reason) { if (activeContext.current === context) setSessionError(reason instanceof FoodSessionError && reason.status === 401 ? 'Sua sessão expirou. Entre novamente.' : 'Não foi possível alterar a taxa. Tente novamente.'); }
    finally { setSessionBusy(null); }
  };
  const loadCatalog = async () => {
    if (catalogLoading) return;
    setCatalogLoading(true); setCatalogError('');
    try {
      const result = await getFoodProducts(fetch, company, branchId, new AbortController().signal);
      if (activeContext.current === context) setCatalog({ context, products: result.products });
    } catch { if (activeContext.current === context) setCatalogError('Não foi possível carregar o cardápio agora.'); } finally { setCatalogLoading(false); }
  };
  useEffect(() => { if (catalogOpen && branchId) void loadCatalog(); }, [catalogOpen, branchId]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !currentData?.canManage || !branchId) return;
    const input = { name: name.trim(), area: area.trim(), capacity: capacity ? Number(capacity) : null };
    if (!input.name || !input.area || (input.capacity !== null && (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 30))) { setError('Confira o nome, o ambiente e a capacidade da mesa.'); return; }
    const payload = foodRequestPayload(context, input);
    if (!request.current || request.current.payload !== payload) request.current = { payload, key: crypto.randomUUID() };
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await createFoodTable(fetch, company, branchId, input, request.current.key);
      if (activeContext.current !== context) return;
      setData(previous => previous?.context === context ? { ...previous, tables: previous.tables.some(table => table.id === result.table.id) ? previous.tables : [...previous.tables, result.table] } : previous);
      setName(''); setArea(''); setCapacity(''); setFormOpen(false); request.current = null;
      setNotice(result.replayed ? 'O cadastro anterior foi confirmado.' : 'Mesa cadastrada.');
      refreshSilent();
    } catch (reason) {
      if (activeContext.current !== context) return;
      if (reason instanceof FoodTablesError && reason.status === 401) { setData(null); setSelected(null); setError('Sua sessão expirou. Entre novamente para consultar as mesas.'); }
      else if (reason instanceof FoodTablesError && reason.status === 404) { setData(null); setSelected(null); setError('A empresa não está disponível para o Planora Food ou seu acesso foi alterado.'); }
      else if (reason instanceof FoodTablesError && reason.status === 403) { setData(previous => previous ? { ...previous, canManage: false } : null); setFormOpen(false); setError('Sua permissão de cadastro foi alterada.'); }
      else if (reason instanceof FoodTablesError && reason.code === 'TABLE_CONFLICT') setError('Já existe uma mesa com esse nome neste ambiente.');
      else if (reason instanceof FoodTablesError && reason.code === 'IDEMPOTENCY_CONFLICT') setError('Esta tentativa já foi usada para outro cadastro.');
      else setError('Não foi possível confirmar o cadastro. Tente novamente com os mesmos dados.');
    } finally { setSaving(false); }
  }
  const now = Date.now();
  const activeItems = session?.items.filter(item => item.state !== 'cancelled') ?? [];
  const filteredItems = orderFilter === 'Todos' ? activeItems : activeItems.filter(item => (item.category ?? 'Outros') === orderFilter);
  const draftCount = session?.items.filter(item => item.state === 'draft').length ?? 0;
  const catalogVisible = catalog && catalog.context === context ? catalog.products.filter(product => (catalogCategory === 'Todos' || product.category === catalogCategory) && `${product.name} ${product.description}`.toLocaleLowerCase('pt-BR').includes(catalogQuery.toLocaleLowerCase('pt-BR'))) : [];
  return <><FoodHeading title="Mesas" description={`Mesas cadastradas em ${company.name}.`}>{branches && branches.length > 1 ? <label className="fd-real-branch">Unidade<select value={branchId} disabled={saving} onChange={event => { setData(null); setSelected(null); setFormOpen(false); setName(''); setArea(''); setCapacity(''); setError(''); setNotice(''); setLoading(true); request.current = null; setBranchId(event.target.value); }}>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label> : branches?.length === 1 ? <span className="fd-static-chip">{branches[0].name}</span> : null}{currentData?.canManage && <button className="fd-primary" type="button" onClick={() => { setFormOpen(value => !value); setError(''); setNotice(''); }} aria-expanded={formOpen}><Plus size={17}/> Nova mesa</button>}</FoodHeading>
    <div className="fd-mobile-screen">
      <div className="fd-mobile-title-row"><h1>Mesas</h1><div className="fd-mobile-tools"><button type="button" aria-label="Buscar mesa" aria-pressed={mobileSearch} className={mobileSearch ? 'is-active' : ''} onClick={() => { setMobileSearch(value => !value); }}><MagnifyingGlass size={24}/></button><button type="button" aria-label="Alternar visualização" onClick={() => setView(view === 'grade' ? 'lista' : 'grade')}><SquaresFour size={24}/></button></div></div>
      <p className="fd-mobile-sub">{activeArea === 'Todas' ? 'Todos os ambientes' : activeArea} • {visible.length} {visible.length === 1 ? 'mesa' : 'mesas'}</p>
      {mobileSearch && <label className="fd-mobile-search"><MagnifyingGlass size={18}/><span className="fd-sr">Buscar mesa</span><input autoFocus placeholder="Buscar mesa ou ambiente..." value={mobileQuery} onChange={event => setMobileQuery(event.target.value)}/></label>}
      <div className="fd-mobile-areas">{areasWithAll.map(item => <button key={item} type="button" className={activeArea === item ? 'is-active' : ''} aria-pressed={activeArea === item} onClick={() => { setTab(item); setSelected(null); setMobileQuery(''); }}>{item}</button>)}</div>
    </div>
    {loading && <section className="fd-panel fd-real-empty" role="status">Carregando mesas…</section>}
    {error && <div className="fd-real-feedback is-error" role="alert">{error}{!currentData && <button type="button" className="fd-secondary" onClick={() => { setError(''); setLoading(true); setRevision(value => value + 1); }}>Tentar novamente</button>}</div>}
    {notice && <p className="fd-real-feedback" role="status">{notice}</p>}
    {!loading && !error && branches?.length === 0 && <section className="fd-panel fd-real-empty"><span className="fd-metric-icon"><Table size={22}/></span><h2>Nenhuma unidade disponível</h2><p>É necessário ter acesso a uma unidade para consultar as mesas.</p></section>}
    {formOpen && currentData?.canManage && <form className="fd-panel fd-real-form" onSubmit={event => void submit(event)}><h2>Cadastrar mesa</h2><div><label>Nome da mesa<input value={name} onChange={event => setName(event.target.value)} required maxLength={60} placeholder="Ex.: Mesa 01" disabled={saving}/></label><label>Ambiente<input value={area} onChange={event => setArea(event.target.value)} required maxLength={60} placeholder="Ex.: Salão" disabled={saving}/></label><label>Capacidade <span>(opcional)</span><input type="number" min="1" max="30" step="1" value={capacity} onChange={event => setCapacity(event.target.value)} placeholder="Pessoas" disabled={saving}/></label></div><div className="fd-real-form-actions"><button className="fd-secondary" type="button" disabled={saving} onClick={() => setFormOpen(false)}>Cancelar</button><button className="fd-primary" type="submit" disabled={saving}>{saving ? 'Salvando…' : 'Salvar mesa'}</button></div></form>}
    {currentData && <>
      {areasWithAll.length > 1 && <div className="fd-tabs-row"><div className="fd-tabs">{areasWithAll.map(item => <button key={item} className={tab === item ? 'is-active' : ''} aria-pressed={tab === item} type="button" onClick={() => { setTab(item); setSelected(null); }}>{item}</button>)}</div><div className="fd-view-toggle"><button type="button" aria-label="Ver em grade" aria-pressed={view === 'grade'} className={view === 'grade' ? 'is-active' : ''} onClick={() => setView('grade')}><SquaresFour size={19}/></button><button type="button" aria-label="Ver em lista" aria-pressed={view === 'lista'} className={view === 'lista' ? 'is-active' : ''} onClick={() => setView('lista')}><ListBullets size={19}/></button></div></div>}
      <div className="fd-tables-layout"><div className={`fd-table-grid ${view === 'lista' ? 'is-list' : ''}`}>{visible.map(table => {
        const live = currentData?.tables.find(entry => entry.id === table.id) ?? table;
        const liveState = live.status;
        const liveSession = live.session;
        return <button key={table.id} type="button" aria-pressed={selected?.id === table.id} className={`fd-dining-table is-${liveState}${selected?.id === table.id ? ' is-selected' : ''}`} onClick={event => { setSelected(live); trigger.current = event.currentTarget; setShowDetail(true); }}>{liveState === 'free' ? <Table size={26}/> : <UsersThree size={26} weight="fill"/>}<strong>{live.name}</strong><small className="fd-dt-area">{live.area}</small><small className="fd-dt-state">{tableStateLabel[liveState]}</small>{liveSession && <small className="fd-dt-elapsed"><Clock size={11}/> {elapsedMinutes(liveSession.openedAt, now)} min</small>}{liveSession ? <small className="fd-dt-meta">{liveSession.items} {liveSession.items === 1 ? 'item' : 'itens'} · {money(liveSession.totalCents)}</small> : <small className="fd-dt-meta">{live.capacity ? `Até ${live.capacity} pessoas` : 'Capacidade não informada'}</small>}</button>;
      })}</div>
      {!tables.length && <section className="fd-panel fd-real-empty"><span className="fd-metric-icon"><Table size={22}/></span><h2>Nenhuma mesa cadastrada</h2><p>{currentData.canManage ? 'Cadastre as mesas para organizar os ambientes da sua empresa.' : 'O cadastro de mesas depende da permissão de gerenciamento.'}</p></section>}
      {showDetail && <button type="button" className="fd-modal-backdrop" aria-label="Fechar detalhes" onClick={() => setShowDetail(false)}/>}
      {showDetail && <aside ref={detail} role="dialog" aria-modal="true" aria-labelledby="fd-table-detail-title" className="fd-panel fd-table-detail is-open"><div className="fd-handles" aria-hidden="true"><span/></div>
        {selectedFresh ? <>
          {flow === 'pay' && session && <PayPanel company={company} branchId={branchId} tableId={selectedFresh.id} tableName={selectedFresh.name} totalCents={session.totalCents} onBack={() => setFlow(null)} onDone={() => { setFlow('done'); setDoneMsg(`Pagamento de ${money(session.totalCents)} registrado. A mesa foi liberada.`); refreshSilent(); }}/>}
          {flow === 'transfer' && <TransferPanel company={company} branchId={branchId} tableId={selectedFresh.id} tableName={selectedFresh.name} tables={currentData?.tables ?? []} onBack={() => setFlow(null)} onDone={name => { setFlow('done'); setDoneMsg(`Atendimento transferido para ${name}.`); refreshSilent(); }}/>}
          {flow === 'split' && session && <SplitPanel totalCents={session.totalCents} tableName={selectedFresh.name} onBack={() => setFlow(null)}/>}
          {flow === 'done' && <DonePanel title="Tudo certo" message={doneMsg} onClose={() => { setFlow(null); setShowDetail(false); }}/>}
          {flow === null && <><div className="fd-detail-header"><span className={`fd-table-detail-icon is-${selectedFresh.status}`}><UsersThree size={26}/></span><div><h2 id="fd-table-detail-title">{selectedFresh.name}</h2><p><span className="fd-occupied-pill"><Clock size={13}/> {`${tableStateLabel[selectedFresh.status]}${selectedFresh.session ? ` · há ${elapsedMinutes(selectedFresh.session.openedAt, now)} min` : ''}`}</span></p></div><div className="fd-detail-actions"><button type="button" className="fd-icon-btn" aria-label="Mais opções do atendimento" onClick={() => setDetailTab(detailTab === 'detalhes' ? 'pedido' : 'detalhes')}><DotsThree size={23}/></button><button ref={closeDetail} type="button" className="fd-icon-btn" aria-label="Fechar detalhes" onClick={() => setShowDetail(false)}><X size={22}/></button></div></div>
          {selectedFresh.status === 'free' && currentData.canManage && <form className="fd-panel fd-real-form fd-open-form" onSubmit={event => void openSession(event)}><h2>Iniciar atendimento</h2><div><label>Pessoas na mesa <span>(opcional)</span><input type="number" min="1" max="30" step="1" inputMode="numeric" value={partySize} onChange={event => setPartySize(event.target.value)} disabled={sessionBusy !== null} placeholder="Ex.: 4"/></label><label>Observações <span>(opcional)</span><input value={openingNotes} onChange={event => setOpeningNotes(event.target.value)} maxLength={300} disabled={sessionBusy !== null} placeholder="Ex.: aniversário, cadeirão, preferência por mesa perto da janela"/></label></div><div className="fd-real-form-actions"><button className="fd-primary" type="submit" disabled={sessionBusy !== null}>{sessionBusy === 'open' ? 'Abrindo…' : 'Iniciar atendimento'}</button></div>{sessionError && <p className="fd-inline-error" role="alert">{sessionError}</p>}<p className="fd-demo-note">O garçom autenticado será vinculado ao atendimento e a comanda será aberta.</p></form>}
          {selectedFresh.status === 'free' && !currentData.canManage && <p className="fd-inline-empty">Seu perfil não tem permissão para abrir mesas.</p>}
          {(selectedFresh.status === 'occupied' || selectedFresh.status === 'awaiting_bill') && sessionError && !session && <div className="fd-real-feedback is-error" role="alert">{sessionError}<button type="button" className="fd-secondary" onClick={() => setRevision(value => value + 1)}>Tentar novamente</button></div>}
          {(selectedFresh.status === 'occupied' || selectedFresh.status === 'awaiting_bill') && session && <>
            <div className="fd-detail-tabs" role="tablist" aria-label="Seções do atendimento">{([['pedido', 'Pedido'], ['clientes', 'Clientes'], ['detalhes', 'Detalhes']] as const).map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={detailTab === key} className={detailTab === key ? 'is-active' : ''} onClick={() => setDetailTab(key)}>{label}</button>)}</div>
            {sessionError && <p className="fd-inline-error" role="alert">{sessionError}</p>}
            {detailTab === 'pedido' && <div className="fd-tab-panel" role="tabpanel">
              <h3 className="fd-order-title">Pedido atual ({activeItems.length} {activeItems.length === 1 ? 'item' : 'itens'})</h3>
              {categoriesInItems.length > 0 && <div className="fd-mobile-cats" role="tablist" aria-label="Filtrar itens por categoria">{['Todos', ...categoriesInItems].map(item => <button key={item} type="button" role="tab" aria-selected={orderFilter === item} aria-pressed={orderFilter === item} className={orderFilter === item ? 'is-active' : ''} onClick={() => setOrderFilter(item)}>{item}</button>)}</div>}
              {activeItems.length === 0 && <p className="fd-inline-empty">Nenhum item na comanda. {currentData.canManage ? 'Toque em Adicionar itens para começar.' : 'Aguarde os itens do pedido.'}</p>}
              {activeItems.length > 0 && filteredItems.length === 0 && <p className="fd-inline-empty">Nenhum item em {orderFilter}.</p>}
              {filteredItems.length > 0 && <ul className="fd-order-list">{filteredItems.map(item => <ItemLine key={item.id} item={item} canManage={currentData.canManage} busy={sessionBusy} onQuantity={(id, quantity) => void updateItem(id, { quantity })} onNotes={(id, notes) => void updateItem(id, { notes })} onRemove={id => void removeItem(id)} onDelivered={id => void advanceItem(id, 'delivered')} onCancel={id => void advanceItem(id, 'cancelled')}/>)}</ul>}
              <div className="fd-order-totals"><div><span>Subtotal</span><strong>{money(session.itemCents)}</strong></div>{session.serviceFeePercent > 0 && <div className={session.feeWaived ? 'is-waived' : undefined}><span>Taxa de serviço ({session.serviceFeePercent}%){currentData.canManage && <button type="button" className="fd-fee-toggle" disabled={sessionBusy !== null} onClick={() => void toggleFee()}>{sessionBusy === 'fee' ? 'Salvando…' : session.feeWaived ? 'Incluir' : 'Remover'}</button>}</span><strong>{session.feeWaived ? 'Removida' : money(session.feeCents)}</strong></div>}<div className="is-total"><span>Total</span><strong>{money(session.totalCents)}</strong></div></div>
              {currentData.canManage && session.state === 'open' && draftCount > 0 && <button type="button" className="fd-pay-btn fd-send-btn" disabled={sessionBusy !== null} onClick={() => void sendToKitchen()}><CheckCircle size={20}/> {sessionBusy === 'send' ? 'Enviando…' : `Enviar para cozinha (${draftCount})`}</button>}
              {currentData.canManage && session.state === 'open' && !catalogOpen && <button type="button" className="fd-add-items" onClick={() => { setCatalogOpen(true); setCatalogError(''); }}><Plus size={20}/> Adicionar itens</button>}
              {currentData.canManage && catalogOpen && <div className="fd-catalog"><div className="fd-catalog-head"><FoodSearch value={catalogQuery} onChange={setCatalogQuery} placeholder="Buscar produto no cardápio..."/><button type="button" className="fd-icon-action" aria-label="Fechar catálogo" onClick={() => setCatalogOpen(false)}><X size={17}/></button></div><div className="fd-tabs fd-catalog-cats">{['Todos', ...menuCategories].map(item => <button type="button" key={item} className={catalogCategory === item ? 'is-active' : ''} aria-pressed={catalogCategory === item} onClick={() => setCatalogCategory(item)}>{item}</button>)}</div>{catalogLoading && <p className="fd-inline-empty">Carregando cardápio…</p>}{catalogError && <p className="fd-inline-error" role="alert">{catalogError} <button type="button" className="link-button" onClick={() => void loadCatalog()}>Tentar novamente</button></p>}{!catalogLoading && !catalogError && <ul className="fd-catalog-list">{catalogVisible.map(product => <li key={product.id}><button type="button" disabled={sessionBusy !== null} onClick={() => void addItem(product)}><span className="fd-catalog-name">{product.name}</span><small>{product.category}</small><b>{money(product.priceCents)}</b></button></li>)}{catalogVisible.length === 0 && <li className="fd-inline-empty">Nenhum produto encontrado.</li>}</ul>}</div>}
              {currentData.canManage && <div className="fd-action-row"><button type="button" className="fd-action-btn" onClick={() => window.print()}><Printer size={22}/><span>Imprimir comanda</span></button><button type="button" className="fd-action-btn" onClick={() => setFlow('transfer')}><ArrowsLeftRight size={22}/><span>Transferir mesa</span></button><button type="button" className="fd-action-btn" onClick={() => setFlow('split')}><UsersThree size={22}/><span>Dividir conta</span></button></div>}
              {currentData.canManage && <button type="button" className="fd-pay-btn" disabled={activeItems.length === 0 || sessionBusy !== null} onClick={() => setFlow('pay')}><CreditCard size={22}/> Finalizar pagamento</button>}
              {session.state === 'awaiting_bill' && <p className="fd-bill-wait"><Clock size={16}/> Conta solicitada · aguarde o caixa.</p>}
              <p className="fd-demo-note">A taxa de serviço é a que a unidade configurou (0 quando nenhuma); nada é presumido. O pagamento é lançado pelo operador autorizado; nenhuma cobrança externa é disparada.</p>
            </div>}
            {detailTab === 'clientes' && <div className="fd-tab-panel" role="tabpanel"><dl className="fd-detail-status fd-detail-status-stack"><div><span>Pessoas na mesa</span><strong>{session.partySize ?? 'Não informado'}</strong></div><div><span>Responsável</span><strong>{session.openedBy}</strong></div><div><span>Cliente cadastrado</span><strong>Módulo de clientes ainda não está disponível</strong></div><div><span>Observações do atendimento</span><strong>{session.notes || 'Nenhuma'}</strong></div></dl></div>}
            {detailTab === 'detalhes' && <div className="fd-tab-panel" role="tabpanel"><dl className="fd-detail-status"><div><span>Ambiente</span><strong>{selectedFresh.area}</strong></div><div><span>Capacidade</span><strong>{selectedFresh.capacity ? `${selectedFresh.capacity} pessoas` : 'Não informada'}</strong></div><div><span>Aberta às</span><strong>{clockTime(session.openedAt)}</strong></div><div><span>Tempo de ocupação</span><strong>{elapsedMinutes(session.openedAt, now)} min</strong></div></dl><h3 className="fd-history-title">Histórico</h3><ol className="fd-history-list">{session.events.map((event, index) => <li key={`${event.at}-${index}`}><time>{clockTime(event.at)}</time><span>{eventLine(event)}</span><small>{event.actor}</small></li>)}</ol></div>}
          </>}
          {(selectedFresh.status === 'cleaning' || selectedFresh.status === 'blocked') && <p className="fd-inline-empty">{selectedFresh.status === 'cleaning' ? 'Mesa em limpeza. Nenhum atendimento pode ser iniciado agora.' : 'Mesa bloqueada pelo restaurante. Nenhum atendimento pode ser aberto.'}</p>}
          </>}
        </> : <p className="fd-inline-empty">Toque em uma mesa para ver os detalhes.</p>}</aside>}
      </div>
      <p className="fd-real-summary"><strong>{tables.length} {tables.length === 1 ? 'mesa cadastrada' : 'mesas cadastradas'}</strong><span>{tables.filter(t => t.status === 'occupied').length} ocupadas · {tables.filter(t => t.status === 'awaiting_bill').length} aguardando conta</span></p>
    </>}
  </>;
}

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
  return <><FoodHeading title="Cardápio" description={`Produtos cadastrados em ${company.name}.`}>{branches && branches.length > 1 ? <label className="fd-real-branch">Unidade<select value={branchId} disabled={saving} onChange={event => { setData(null); setFormOpen(false); setEditing(null); setName(''); setDescription(''); setCategory('Pizzas'); setPrice(''); setError(''); setNotice(''); setLoading(true); request.current = null; setBranchId(event.target.value); }}>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label> : branches?.length === 1 ? <span className="fd-static-chip">{branches[0].name}</span> : null}{currentData?.canManage && <button className="fd-primary" type="button" onClick={() => { setFormOpen(value => !value); setEditing(null); setName(''); setDescription(''); setCategory('Pizzas'); setPrice(''); setError(''); setNotice(''); }} aria-expanded={formOpen}><Plus size={17}/> Novo produto</button>}</FoodHeading>
    {loading && <section className="fd-panel fd-real-empty" role="status">Carregando cardápio…</section>}
    {error && <div className="fd-real-feedback is-error" role="alert">{error}{!currentData && <button type="button" className="fd-secondary" onClick={() => { setError(''); setLoading(true); setRevision(value => value + 1); }}>Tentar novamente</button>}</div>}
    {notice && <p className="fd-real-feedback" role="status">{notice}</p>}
    {!loading && !error && branches?.length === 0 && <section className="fd-panel fd-real-empty"><span className="fd-metric-icon"><ForkKnife size={22}/></span><h2>Nenhuma unidade disponível</h2><p>É necessário ter acesso a uma unidade para consultar o cardápio.</p></section>}
    {formOpen && currentData?.canManage && <form className="fd-panel fd-real-form" onSubmit={event => void submit(event)}><h2>{editing ? `Editar ${editing.name}` : 'Cadastrar produto'}</h2><div><label>Nome do produto<input value={name} onChange={event => setName(event.target.value)} required maxLength={100} placeholder="Ex.: Pizza Calabresa" disabled={saving}/></label><label>Descrição <span>(opcional)</span><input value={description} onChange={event => setDescription(event.target.value)} maxLength={120} placeholder="Ex.: Grande · 8 fatias" disabled={saving}/></label><label>Categoria<select value={category} onChange={event => setCategory(event.target.value)} disabled={saving}>{menuCategories.map(item => <option key={item}>{item}</option>)}</select></label><label>Preço em reais<input value={price} onChange={event => setPrice(event.target.value)} required inputMode="decimal" placeholder="Ex.: 69,90" disabled={saving}/></label></div><div className="fd-real-form-actions"><button className="fd-secondary" type="button" disabled={saving} onClick={() => { setFormOpen(false); setEditing(null); setName(''); setDescription(''); setPrice(''); setError(''); }}>Cancelar</button><button className="fd-primary" type="submit" disabled={saving}>{saving ? 'Salvando…' : editing ? 'Salvar alterações' : 'Salvar produto'}</button></div></form>}
    {currentData && <>
      <div className="fd-tabs-row"><div className="fd-tabs">{cats.map(item => <button type="button" key={item} className={filter === item ? 'is-active' : ''} aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>)}</div></div><FoodSearch value={query} onChange={setQuery} placeholder="Buscar produto no cardápio..."/>
      <p className="fd-real-summary"><strong>{currentData.products.length} {currentData.products.length === 1 ? 'produto cadastrado' : 'produtos cadastrados'}</strong><span>O vínculo com o estoque chega em uma próxima etapa.</span></p>
      {visible.length ? <div className="fd-product-grid">{visible.map(product => <article className="fd-product-card fd-real-product" key={product.id}><img className="fd-product-image is-large" src={categoryArt[product.category] ?? categoryArt.Outros} alt="" loading="lazy"/><strong>{product.name}</strong><span>{product.description || product.category}</span><div><b>{money(product.priceCents)}</b><small>{product.category}</small></div>{currentData.canManage && <button type="button" className="fd-secondary fd-mini fd-product-edit" onClick={() => { setEditing(product); setName(product.name); setDescription(product.description); setCategory(product.category); setPrice((product.priceCents / 100).toFixed(2).replace('.', ',')); setFormOpen(true); setError(''); setNotice(''); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Editar</button>}</article>)}</div> : <section className="fd-panel fd-real-empty"><span className="fd-metric-icon"><ForkKnife size={22}/></span><h2>{currentData.products.length ? 'Nenhum produto encontrado' : 'Nenhum produto cadastrado'}</h2><p>{currentData.products.length ? 'Tente outra busca ou categoria.' : currentData.canManage ? 'Cadastre os produtos da sua unidade para organizar o cardápio.' : 'O cadastro de produtos depende da permissão de gerenciamento.'}</p></section>}
    </>}
  </>;
}

export function KitchenPage({ company }: CompanyPageProps) {
  const [branches, setBranches] = useState<FoodBranch[] | null>(null); const [branchId, setBranchId] = useState('');
  const [items, setItems] = useState<FoodKitchenItem[] | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [busy, setBusy] = useState<string | null>(null); const [revision, setRevision] = useState(0); const silentRef = useRef(false);
  const refreshSilent = () => { silentRef.current = true; setRevision(value => value + 1); };
  const context = foodContextKey(company, branchId); const activeContext = useRef(context);
  activeContext.current = context;
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) refreshSilent(); }, 5000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const silent = silentRef.current;
    silentRef.current = false;
    if (!silent) setLoading(true);
    async function load() {
      const units = await getFoodBranches(fetch, company, controller.signal);
      if (controller.signal.aborted) return;
      setBranches(units);
      const { selected, changed } = foodBranchSelection(branchId, units);
      if (changed) { setItems(null); setBranchId(selected); if (selected) return; }
      if (!selected) { setItems(null); setError(''); if (!silent) setLoading(false); return; }
      const result = await getKitchen(fetch, company, selected, controller.signal);
      if (!controller.signal.aborted) { setItems(result.items); setError(''); if (!silent) setLoading(false); }
    }
    void load().catch(() => { if (!controller.signal.aborted) { if (!silent) { setItems(null); setLoading(false); } setError('Não foi possível carregar a cozinha. Tente novamente.'); } });
    return () => controller.abort();
  }, [company, branchId, revision]);
  const groups: { state: FoodKitchenItem['state']; title: string }[] = [{ state: 'sent', title: 'Aguardando preparo' }, { state: 'preparing', title: 'Em preparo' }, { state: 'ready', title: 'Prontos para servir' }];
  const advance = async (item: FoodKitchenItem, action: 'preparing' | 'ready') => {
    if (busy !== null) return;
    setBusy(item.id); setError('');
    try {
      await advanceSessionItem(fetch, company, branchId, item.tableId, item.id, action);
      setItems(previous => previous ? previous.map(entry => entry.id === item.id ? { ...entry, state: action } : entry) : previous);
      refreshSilent();
    }
    catch { setError('Não foi possível atualizar o item. Tente novamente.'); }
    finally { setBusy(null); }
  };
  return <><FoodHeading title="Cozinha" description={`Itens em preparo em ${company.name}.`}>{branches && branches.length > 1 ? <label className="fd-real-branch">Unidade<select value={branchId} onChange={event => setBranchId(event.target.value)}>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label> : branches?.length === 1 ? <span className="fd-static-chip">{branches[0].name}</span> : null}</FoodHeading>
    {loading && <section className="fd-panel fd-real-empty" role="status">Carregando cozinha…</section>}
    {error && <div className="fd-real-feedback is-error" role="alert">{error}{!items && <button type="button" className="fd-secondary" onClick={() => { setError(''); setLoading(true); setRevision(value => value + 1); }}>Tentar novamente</button>}</div>}
    {items && <div className="fd-kitchen-grid">{groups.map(group => <section key={group.state} className={`fd-panel fd-kitchen-col is-${group.state}`}><h2>{group.title}<span className="fd-kitchen-count">{items.filter(item => item.state === group.state).length}</span></h2>{items.filter(item => item.state === group.state).length === 0 ? <p className="fd-inline-empty">Nenhum item neste estágio.</p> : <ul className="fd-kitchen-list">{items.filter(item => item.state === group.state).map(item => <li key={item.id} className="fd-kitchen-item"><div><strong>{item.quantity}× {item.name}</strong><small>{item.tableName} · {item.tableArea}{item.notes ? ` · ${item.notes}` : ''}</small></div>{item.state === 'sent' ? <button type="button" className="fd-secondary fd-mini" disabled={busy !== null} onClick={() => void advance(item, 'preparing')}>Em preparo</button> : item.state === 'preparing' ? <button type="button" className="fd-primary fd-mini" disabled={busy !== null} onClick={() => void advance(item, 'ready')}>Pronto</button> : <span className="fd-item-badge is-ready"><Clock size={13}/> Aguardando garçom</span>}</li>)}</ul>}</section>)}</div>}
    {items && items.length === 0 && <p className="fd-demo-note">Nenhum item enviado à cozinha no momento. O garçom envia pelo painel da mesa.</p>}
  </>;
}

export function UnavailablePage({ section, companyName }: { section: string; companyName: string }) {
  return <><FoodHeading title={section} description={`Acompanhe as informações de ${companyName}.`}/><div className="fd-metric-grid"><FoodMetric icon={<ChartLineUp/>} label="Faturamento" value="—"/><FoodMetric icon={<ShoppingCart/>} label="Pedidos" value="—"/><FoodMetric icon={<ChartBar/>} label="Ticket médio" value="—"/><FoodMetric icon={<Table/>} label="Mesas" value="—"/></div><section className="fd-panel fd-unavailable"><span className="fd-metric-icon"><ChartBar size={22}/></span><h2>Dados operacionais ainda indisponíveis</h2><p>Os dados aparecerão quando os módulos estiverem conectados; nenhuma venda, pedido ou pagamento foi criado.</p></section></>;
}
