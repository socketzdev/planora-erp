import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowsLeftRight, CreditCard, Desk as Table, DotsThree, MagnifyingGlass, Plus, Printer, SquaresFour, ListBullets, UsersThree, X, CheckCircle, Clock } from '@phosphor-icons/react';
import { FoodHeading, FoodSearch, money } from './FoodDashboardUI';
import { FoodTablesError, createFoodTable, getFoodTables, getFoodBranches, type FoodBranch, type FoodTable } from './food-tables-api.mjs';
import { FoodSessionError, getFoodSession, openFoodSession, addSessionItem, setSessionFeeWaiver, updateSessionItem, removeSessionItem, sendSessionItems, advanceSessionItem, type FoodSession } from './food-session-api.mjs';
import { PayPanel, TransferPanel, SplitPanel, DonePanel } from './FoodServiceActions';
import { getFoodProducts, type FoodProduct } from './food-products-api.mjs';
import { currentFoodData, foodBranchSelection, foodContextKey, foodRequestPayload } from './food-context.mjs';
import { menuCategories, tableStateLabel, byFirst, activeItemsSafe, elapsedMinutes, clockTime, eventLine } from './FoodPageShared';
import { FoodTableCard, ItemLine, retotalFees } from './FoodTableElements';
import {FoodTicketPreview} from './FoodTicketPreview';
import {FoodPrintQueue} from './FoodPrintQueue';
import {useFoodRealtime} from './useFoodRealtime';
import {prepareFoodPendingAdd,clearFoodPendingAdd,pendingFoodAddScope} from './food-pending-add.mjs';
import { FoodSessionCustomerPanel } from './FoodSessionCustomerPanel';
import type { CompanyPageProps, TableResult, SessionLoad } from './FoodPageShared';

export function MesasPage({ company }: CompanyPageProps) {
  const [data, setData] = useState<TableResult | null>(null); const [branches, setBranches] = useState<FoodBranch[] | null>(null); const [branchId, setBranchId] = useState('');
  const [loading, setLoading] = useState(true); const [revision, setRevision] = useState(0); const [formOpen, setFormOpen] = useState(false); const [saving, setSaving] = useState(false); const silentRef = useRef(false); const fetchingRef=useRef(false); const queuedInvalidate=useRef(false); const addInFlight=useRef(false); const nextPollAt=useRef(0); const blockedPoll=useRef(false); const branchesCache=useRef<{key:string;updatedAt:number;items:FoodBranch[]}|null>(null);
  const refreshSilent = (force=true) => { if(!force&&(blockedPoll.current||Date.now()<nextPollAt.current))return; if(fetchingRef.current){queuedInvalidate.current=true;return;} if(force)blockedPoll.current=false; silentRef.current = true; setRevision(value => value + 1); };
  const [selected, setSelected] = useState<FoodTable | null>(null); const [tab, setTab] = useState('Todas'); const [view, setView] = useState('grade'); const [showDetail, setShowDetail] = useState(false);
  const [detailTab, setDetailTab] = useState<'pedido' | 'clientes' | 'detalhes'>('pedido');
  const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [name, setName] = useState(''); const [area, setArea] = useState(''); const [capacity, setCapacity] = useState('');
  const [partySize, setPartySize] = useState(''); const [openingNotes, setOpeningNotes] = useState('');
  const [sessionLoad, setSessionLoad] = useState<SessionLoad | null>(null); const [sessionError, setSessionError] = useState(''); const [sessionBusy, setSessionBusy] = useState<string | null>(null);
  const [catalogOpen, setCatalogOpen] = useState(false); const [catalogQuery, setCatalogQuery] = useState(''); const [catalogCategory, setCatalogCategory] = useState('Todos'); const [catalog, setCatalog] = useState<{ context: string; products: FoodProduct[] } | null>(null); const [catalogLoading, setCatalogLoading] = useState(false); const [catalogError, setCatalogError] = useState('');
  const [ticketOpen,setTicketOpen]=useState(false);
  const [ticketIds,setTicketIds]=useState<string[]|null>(null);
  const [focusedPrintJobId,setFocusedPrintJobId]=useState<string|null>(null);
  const [mobileSearch, setMobileSearch] = useState(false); const [mobileQuery, setMobileQuery] = useState(''); const [orderFilter, setOrderFilter] = useState<'Todos' | string>('Todos'); const [flow, setFlow] = useState<null | 'pay' | 'transfer' | 'split' | 'done'>(null); const [doneMsg, setDoneMsg] = useState('');
  const request = useRef<{ payload: string; key: string } | null>(null); const sessionRequest = useRef<{ payload: string; key: string } | null>(null);
  const detail = useRef<HTMLElement>(null); const closeDetail = useRef<HTMLButtonElement>(null); const trigger = useRef<HTMLButtonElement>(null);
  const closeDetails = () => {
    setShowDetail(false);
    setFlow(null);
    setDoneMsg('');
    setCatalogOpen(false);
    setTicketOpen(false);
  };
  const context = foodContextKey(company, branchId); const activeContext = useRef(context);
  activeContext.current = context;
  const currentData = currentFoodData(data, context, loading);
  const session = sessionLoad?.context === context && sessionLoad.tableId === selected?.id ? sessionLoad.session : null;
  const liveStatus=useFoodRealtime(company,branchId,()=>refreshSilent(true));
  useEffect(() => {
    const controller = new AbortController();
    fetchingRef.current=true;
    const silent = silentRef.current;
    silentRef.current = false;
    if (!silent) setLoading(true);
    async function load() {
      const key=`${company.tenantId}:${company.id}`;
      const cached=branchesCache.current;
      const reuse=Boolean(silent&&cached&&cached.key===key&&Date.now()-cached.updatedAt<60000);
      const units=reuse&&cached ? cached.items : await getFoodBranches(fetch, company, controller.signal);
      if(controller.signal.aborted)return;
      if(!reuse)branchesCache.current={key,updatedAt:Date.now(),items:units};
      setBranches(units);
      const { selected, changed } = foodBranchSelection(branchId, units);
      if (changed) { queuedInvalidate.current=false; setData(null); setFormOpen(false); setSelected(null); setName(''); setArea(''); setCapacity(''); setNotice(''); request.current = null; setBranchId(selected); if (selected) return; }
      if (!selected) { setData(null); setError(''); if (!silent) setLoading(false); return; }
      const result = await getFoodTables(fetch, company, selected, controller.signal);
      if (!controller.signal.aborted) { blockedPoll.current=false;nextPollAt.current=0;setData({ ...result, context: foodContextKey(company, selected) }); setError(''); if (!silent) setLoading(false); }
    }
    void load().catch(reason => {
      if (controller.signal.aborted) return;
      if(reason instanceof FoodTablesError&&[401,403,404,428].includes(reason.status)){
        blockedPoll.current=true;queuedInvalidate.current=false;
        setData(null);setSessionLoad(null);setSelected(null);setCatalog(null);setShowDetail(false);
      }else nextPollAt.current=Date.now()+12000;
      const message = reason instanceof FoodTablesError && reason.status === 401 ? 'Sua sessão expirou. Entre novamente para consultar as mesas.' : reason instanceof FoodTablesError && reason.status === 404 ? 'A empresa ou unidade não está disponível para sua conta.' : 'Não foi possível carregar as mesas. Tente novamente.';
      if (silent) { setError(message); return; }
      setData(null); setLoading(false); setError(message);
    }).finally(()=>{if(!controller.signal.aborted){fetchingRef.current=false;
        if(queuedInvalidate.current&&!blockedPoll.current){queuedInvalidate.current=false;queueMicrotask(()=>refreshSilent(true));}
      }});
    return () => {controller.abort();fetchingRef.current=false;};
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
    const previousOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const handle = (event: KeyboardEvent) => {
      // A nested print dialog must own Escape and Tab while open.
      if (document.querySelector('.fd-ticket-dialog')) return;
      if (event.key === 'Escape') { event.preventDefault(); closeDetails(); return; }
      if (event.key !== 'Tab') return;
      const controls = Array.from(detail.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href]') ?? [])
        .filter(control => control.getClientRects().length > 0);
      if (!controls.length) return;
      if (!controls.some(control => control.contains(document.activeElement))) {
        event.preventDefault();
        (event.shiftKey ? controls[controls.length - 1] : controls[0]).focus();
        return;
      }
      if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls[controls.length - 1].focus(); }
      else if (!event.shiftKey && document.activeElement === controls[controls.length - 1]) { event.preventDefault(); controls[0].focus(); }
    };
    window.addEventListener('keydown', handle); return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', handle); trigger.current?.focus(); };
  }, [showDetail]);
  // The sheet must not survive its table disappearing after a realtime update.
  useEffect(() => {
    if (currentData && selected && !currentData.tables.some(table => table.id === selected.id)) {
      closeDetails();
      setSelected(null);
    }
  }, [currentData, selected]);
  useEffect(() => { if (showDetail && !selected) closeDetails(); }, [showDetail, selected]);
  // Nested payment/transfer/split flows replace the header; return keyboard focus to the sheet.
  useEffect(() => {
    if (!showDetail) return;
    if (flow === null) closeDetail.current?.focus();
    else detail.current?.querySelector<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')?.focus();
  }, [showDetail, flow]);
  useEffect(() => { setFlow(null); setDoneMsg(''); setDetailTab('pedido'); setCatalogOpen(false); setCatalogQuery(''); setCatalogCategory('Todos'); setSessionError(''); setPartySize(''); setOpeningNotes(''); }, [selected?.id]);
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
    if (sessionBusy !== null || !selectedFresh || !branchId || !currentData?.canServe) return;
    const size = partySize.trim() ? Number(partySize) : null;
    if (size !== null && (!Number.isInteger(size) || size < 1 || size > 30)) { setSessionError('Informe um número de pessoas entre 1 e 30.'); return; }
    const input = { partySize: size, notes: openingNotes.trim() };
    const payload = foodRequestPayload(context, input);
    if (!sessionRequest.current || sessionRequest.current.payload !== payload) sessionRequest.current = { payload, key: crypto.randomUUID() };
    setSessionBusy('open'); setSessionError(''); setNotice('');
    try {
      const result = await openFoodSession(fetch, company, branchId, selectedFresh.id, input, sessionRequest.current.key);
      if (activeContext.current !== context) return;
      setSessionLoad({ context, tableId: selectedFresh.id, session: { id: result.session.id, state: result.session.state as FoodSession['state'], openedAt: result.session.openedAt, partySize: result.session.partySize, notes: result.session.notes, openedBy: '', customerId: null, customerName: null, items: [], itemCents: 0, feeCents: 0, serviceFeePercent: 0, feeWaived: false, totalCents: 0, itemCount: 0, quantity: 0, events: [] } });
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
    if(addInFlight.current||sessionBusy!==null||!session||!selectedFresh||!branchId||!currentData?.canServe)return;
    const input={productId:product.id,quantity:1,notes:''};
    const scope=pendingFoodAddScope(company,branchId,selectedFresh.id,session.id,product.id);
    let intent:{key:string;replayed:boolean};
    // Persist the mutation ID before the network request to survive a lost HTTP response.
    try{intent=prepareFoodPendingAdd(window.localStorage,scope,JSON.stringify(input),()=>crypto.randomUUID());}
    catch{setSessionError('Não foi possível guardar esta tentativa com segurança. Confira o armazenamento do navegador.');return;}
    addInFlight.current=true;setSessionBusy('add:'+product.id);setSessionError('');
    try{
      const result=await addSessionItem(fetch,company,branchId,selectedFresh.id,input,intent.key);
      clearFoodPendingAdd(window.localStorage,scope,intent.key);
      if(activeContext.current!==context)return;
      // Already committed mutations must not be applied twice to optimistic totals.
      if(!result.replayed)setSessionLoad(previous=>previous?.context===context&&previous.session
        ?{...previous,session:{...previous.session,
          items:[...previous.session.items.filter(item=>item.id!==result.item.id),result.item],
          ...retotalFees(previous.session,result.item.unitPriceCents*result.item.quantity),
          itemCount:previous.session.itemCount+1,quantity:previous.session.quantity+1}}:previous);
      else setNotice('Pedido já registrado anteriormente. Comanda atualizada sem duplicar.');
      refreshSilent();
    }catch(reason){
      if(activeContext.current!==context)return;
      setSessionError(reason instanceof FoodSessionError&&reason.status===401?'Sua sessão expirou. Entre novamente.'
        :reason instanceof FoodSessionError&&reason.code==='SESSION_CLOSED'?'Atendimento encerrado. Atualizando…'
        :'Envio incerto. Repita a tentativa deste produto para recuperar o pedido sem duplicar.');
      if(reason instanceof FoodSessionError&&reason.code==='SESSION_CLOSED')refreshSilent();
    }finally{addInFlight.current=false;setSessionBusy(null);}
  };
  const updateItem = async (itemId: string, patch: { quantity?: number; notes?: string }) => {
    if (sessionBusy !== null || !session || !selectedFresh || !currentData?.canServe) return;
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
    if (sessionBusy !== null || !session || !selectedFresh || !currentData?.canServe) return;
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
    if (sessionBusy !== null || !session || !selectedFresh || !currentData?.canServe) return;
    setSessionBusy(`${action}:${itemId}`); setSessionError('');
    try {
      await advanceSessionItem(fetch, company, branchId, selectedFresh.id, itemId, action);
      refreshSilent();
    } catch { if (activeContext.current !== context) return; setSessionError('Não foi possível atualizar o item. Atualizando…'); refreshSilent(); } finally { setSessionBusy(null); }
  };
  const confirmComanda = async () => {
    if (sessionBusy !== null || !session || !selectedFresh || !currentData?.canServe) return;
    setSessionBusy('send'); setSessionError('');
    try {
      const result=await sendSessionItems(fetch,company,branchId,selectedFresh.id);
      if(activeContext.current!==context)return;
      // O banco congela os itens desta via junto da transição dos rascunhos.
      // Uma segunda máquina nunca altera a via salva no primeiro envio.
      setNotice(result.sent>0
        ? `${result.sent} ${result.sent===1?'item enviado':'itens enviados'}. A comanda está na fila até o papel ser conferido.`
        : result.printJobId?'Nenhum item novo enviado. Existe uma comanda pendente para esta mesa; confira a fila de impressão.'
        :'Nenhum item novo para enviar.');
      if(result.printJobId)setFocusedPrintJobId(result.printJobId);
      refreshSilent();
    } catch(reason) {
      if(activeContext.current===context)setSessionError(reason instanceof FoodSessionError&&reason.status===401
        ?'Sua sessão expirou. Entre novamente.'
        :reason instanceof FoodSessionError && reason.code==='INSUFFICIENT_STOCK'
        ?'Estoque insuficiente para enviar a comanda. Nenhum item deste envio foi despachado. Solicite reposição ao gerente.'
        :'Não foi possível confirmar o envio. Confira a fila antes de tentar novamente.');
    } finally{setSessionBusy(null);}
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
  const printableItems=activeItems.filter(item=>item.state!=='draft'&&item.state!=='cancelled');
  const filteredItems = orderFilter === 'Todos' ? activeItems : activeItems.filter(item => (item.category ?? 'Outros') === orderFilter);
  const draftCount = session?.items.filter(item => item.state === 'draft').length ?? 0;
  const catalogVisible = catalog && catalog.context === context ? catalog.products.filter(product => (catalogCategory === 'Todos' || product.category === catalogCategory) && `${product.name} ${product.description}`.toLocaleLowerCase('pt-BR').includes(catalogQuery.toLocaleLowerCase('pt-BR'))) : [];
  return <><FoodHeading title="Mesas" description={`Mesas cadastradas em ${company.name}.`}><span role="status" className="fd-live-status" aria-label="Estado da sincronização">{liveStatus==='live'?'● Tempo real':liveStatus==='offline'?'Sem rede · pedidos não são enviados':liveStatus==='connecting'?'Conectando…':liveStatus==='unauthorized'?'Acesso revogado · sincronização suspensa':'Reconectando · sincronização de segurança'}</span>{branches && branches.length > 1 ? <label className="fd-real-branch">Unidade<select value={branchId} disabled={saving} onChange={event => { setData(null); setSelected(null); setFormOpen(false); setName(''); setArea(''); setCapacity(''); setError(''); setNotice(''); setFocusedPrintJobId(null); setLoading(true); request.current = null; setBranchId(event.target.value); }}>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label> : branches?.length === 1 ? <span className="fd-static-chip">{branches[0].name}</span> : null}{currentData?.canManage && <button className="fd-primary" type="button" onClick={() => { setFormOpen(value => !value); setError(''); setNotice(''); }} aria-expanded={formOpen}><Plus size={17}/> Nova mesa</button>}</FoodHeading>
    <div className="fd-mobile-screen">
      <div className="fd-mobile-title-row"><h1>Mesas</h1><div className="fd-mobile-tools"><button type="button" aria-label="Buscar mesa" aria-pressed={mobileSearch} className={mobileSearch ? 'is-active' : ''} onClick={() => { setMobileSearch(value => !value); }}><MagnifyingGlass size={24}/></button><button type="button" aria-label="Alternar visualização" onClick={() => setView(view === 'grade' ? 'lista' : 'grade')}><SquaresFour size={24}/></button></div></div>
      <p className="fd-mobile-sub">{activeArea === 'Todas' ? 'Todos os ambientes' : activeArea} • {visible.length} {visible.length === 1 ? 'mesa' : 'mesas'}</p>
      {mobileSearch && <label className="fd-mobile-search"><MagnifyingGlass size={18}/><span className="fd-sr">Buscar mesa</span><input autoFocus placeholder="Buscar mesa ou ambiente..." value={mobileQuery} onChange={event => setMobileQuery(event.target.value)}/></label>}
      <div className="fd-mobile-areas">{areasWithAll.map(item => <button key={item} type="button" className={activeArea === item ? 'is-active' : ''} aria-pressed={activeArea === item} onClick={() => { setTab(item); setSelected(null); setMobileQuery(''); }}>{item}</button>)}</div>
    </div>
    {loading && <section className="fd-panel fd-real-empty" role="status">Carregando mesas…</section>}
    {error && <div className="fd-real-feedback is-error" role="alert">{error}{!currentData && <button type="button" className="fd-secondary" onClick={() => { setError(''); setLoading(true); setRevision(value => value + 1); }}>Tentar novamente</button>}</div>}
    {notice && <p className="fd-real-feedback" role="status">{notice}</p>}
    {currentData?.canServe&&branchId&&<FoodPrintQueue company={company} branchId={branchId} focusedJobId={focusedPrintJobId} onFocusConsumed={()=>setFocusedPrintJobId(null)}/>}
    {!loading && !error && branches?.length === 0 && <section className="fd-panel fd-real-empty"><span className="fd-metric-icon"><Table size={22}/></span><h2>Nenhuma unidade disponível</h2><p>É necessário ter acesso a uma unidade para consultar as mesas.</p></section>}
    {formOpen && currentData?.canManage && <form className="fd-panel fd-real-form" onSubmit={event => void submit(event)}><h2>Cadastrar mesa</h2><div><label>Nome da mesa<input value={name} onChange={event => setName(event.target.value)} required maxLength={60} placeholder="Ex.: Mesa 01" disabled={saving}/></label><label>Ambiente<input value={area} onChange={event => setArea(event.target.value)} required maxLength={60} placeholder="Ex.: Salão" disabled={saving}/></label><label>Capacidade <span>(opcional)</span><input type="number" min="1" max="30" step="1" value={capacity} onChange={event => setCapacity(event.target.value)} placeholder="Pessoas" disabled={saving}/></label></div><div className="fd-real-form-actions"><button className="fd-secondary" type="button" disabled={saving} onClick={() => setFormOpen(false)}>Cancelar</button><button className="fd-primary" type="submit" disabled={saving}>{saving ? 'Salvando…' : 'Salvar mesa'}</button></div></form>}
    {currentData && <>
      {areasWithAll.length > 1 && <div className="fd-tabs-row"><div className="fd-tabs">{areasWithAll.map(item => <button key={item} className={tab === item ? 'is-active' : ''} aria-pressed={tab === item} type="button" onClick={() => { setTab(item); setSelected(null); }}>{item}</button>)}</div><div className="fd-view-toggle"><button type="button" aria-label="Ver em grade" aria-pressed={view === 'grade'} className={view === 'grade' ? 'is-active' : ''} onClick={() => setView('grade')}><SquaresFour size={19}/></button><button type="button" aria-label="Ver em lista" aria-pressed={view === 'lista'} className={view === 'lista' ? 'is-active' : ''} onClick={() => setView('lista')}><ListBullets size={19}/></button></div></div>}
      <div className="fd-tables-layout"><div className={`fd-table-grid ${view === 'lista' ? 'is-list' : ''}`}>{visible.map(table => {
        const live = currentData?.tables.find(entry => entry.id === table.id) ?? table;
        return <FoodTableCard key={table.id} table={live} selected={selected?.id === table.id} now={now}
          onSelect={element => { setFlow(null); setDoneMsg(''); setSelected(live); trigger.current = element; setShowDetail(true); }}/>;
      })}</div>
      {!tables.length && <section className="fd-panel fd-real-empty"><span className="fd-metric-icon"><Table size={22}/></span><h2>Nenhuma mesa cadastrada</h2><p>{currentData.canManage ? 'Cadastre as mesas para organizar os ambientes da sua empresa.' : 'O cadastro de mesas depende da permissão de gerenciamento.'}</p></section>}
      {showDetail && <button type="button" className="fd-modal-backdrop" aria-label="Fechar detalhes" onClick={closeDetails}/>}
      {showDetail && <aside ref={detail} role="dialog" aria-modal="true" aria-labelledby="fd-table-detail-title" className="fd-panel fd-table-detail is-open"><div className="fd-handles" aria-hidden="true"><span/></div>
        {(flow !== null || !selectedFresh) && <h2 id="fd-table-detail-title" className="fd-sr">{!selectedFresh ? "Mesa indisponível" : flow === "pay" ? "Finalizar pagamento" : flow === "transfer" ? "Transferir mesa" : flow === "split" ? "Dividir conta" : "Atendimento concluído"}</h2>}
        {selectedFresh ? <>
          {flow === 'pay' && session && <PayPanel company={company} branchId={branchId} tableId={selectedFresh.id} sessionId={session.id} tableName={selectedFresh.name} totalCents={session.totalCents} feeCents={session.feeCents} sessionState={session.state} onBillRequested={()=>refreshSilent()} onBack={() => setFlow(null)} onDone={result => { setFlow('done'); setDoneMsg(result.replayed ? `Pagamento manual de ${money(result.amountCents)} já registrado anteriormente. Nenhum novo lançamento foi criado.` : `Pagamento manual de ${money(result.amountCents)} lançado no caixa. A mesa foi liberada.`); refreshSilent(); }}/>}
          {flow === 'transfer' && <TransferPanel company={company} branchId={branchId} tableId={selectedFresh.id} tableName={selectedFresh.name} tables={currentData?.tables ?? []} onBack={() => setFlow(null)} onDone={name => { setFlow('done'); setDoneMsg(`Atendimento transferido para ${name}.`); refreshSilent(); }}/>}
          {flow === 'split' && session && <SplitPanel company={company} branchId={branchId} tableId={selectedFresh.id} sessionId={session.id} canSettle={currentData.canManage} items={session.items} itemCents={session.itemCents} feeCents={session.feeCents} sessionState={session.state} totalCents={session.totalCents} tableName={selectedFresh.name} onBack={() => setFlow(null)} onDone={result => { setFlow('done'); setDoneMsg(result.replayed ? `O recebimento dividido de ${money(result.amountCents)} já estava registrado. Nenhuma duplicidade foi criada.` : `Recebimentos divididos de ${money(result.amountCents)} registrados no caixa. Mesa liberada.`); refreshSilent(); }}/>}
          {flow === 'done' && <DonePanel title="Tudo certo" message={doneMsg} onClose={closeDetails}/>}
          {flow === null && <><div className="fd-detail-header"><span className={`fd-table-detail-icon is-${selectedFresh.status}`}><UsersThree size={26}/></span><div><h2 id="fd-table-detail-title">{selectedFresh.name}</h2><p><span className="fd-occupied-pill"><Clock size={13}/> {`${tableStateLabel[selectedFresh.status]}${selectedFresh.session ? ` · há ${elapsedMinutes(selectedFresh.session.openedAt, now)} min` : ''}`}</span></p></div><div className="fd-detail-actions"><button type="button" className="fd-icon-btn" aria-label="Mais opções do atendimento" onClick={() => setDetailTab(detailTab === 'detalhes' ? 'pedido' : 'detalhes')}><DotsThree size={23}/></button><button ref={closeDetail} type="button" className="fd-icon-btn" aria-label="Fechar detalhes" onClick={closeDetails}><X size={22}/></button></div></div>
          {selectedFresh.status === 'free' && currentData.canServe && <form className="fd-panel fd-real-form fd-open-form" onSubmit={event => void openSession(event)}><h2>Iniciar atendimento</h2><div><label>Pessoas na mesa <span>(opcional)</span><input type="number" min="1" max="30" step="1" inputMode="numeric" value={partySize} onChange={event => setPartySize(event.target.value)} disabled={sessionBusy !== null} placeholder="Ex.: 4"/></label><label>Observações <span>(opcional)</span><input value={openingNotes} onChange={event => setOpeningNotes(event.target.value)} maxLength={300} disabled={sessionBusy !== null} placeholder="Ex.: aniversário, cadeirão, preferência por mesa perto da janela"/></label></div><div className="fd-real-form-actions"><button className="fd-primary" type="submit" disabled={sessionBusy !== null}>{sessionBusy === 'open' ? 'Abrindo…' : 'Iniciar atendimento'}</button></div>{sessionError && <p className="fd-inline-error" role="alert">{sessionError}</p>}<p className="fd-demo-note">O garçom autenticado será vinculado ao atendimento e a comanda será aberta.</p></form>}
          {selectedFresh.status === 'free' && !currentData.canServe && <p className="fd-inline-empty">Seu perfil não tem permissão para abrir mesas.</p>}
          {(selectedFresh.status === 'occupied' || selectedFresh.status === 'awaiting_bill') && sessionError && !session && <div className="fd-real-feedback is-error" role="alert">{sessionError}<button type="button" className="fd-secondary" onClick={() => setRevision(value => value + 1)}>Tentar novamente</button></div>}
          {(selectedFresh.status === 'occupied' || selectedFresh.status === 'awaiting_bill') && session && <>
            <div className="fd-detail-tabs" role="tablist" aria-label="Seções do atendimento">{(currentData.canManage ? ([['pedido', 'Pedido'], ['clientes', 'Clientes'], ['detalhes', 'Detalhes']] as const) : ([['pedido', 'Pedido'], ['detalhes', 'Detalhes']] as const)).map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={detailTab === key} className={detailTab === key ? 'is-active' : ''} onClick={() => setDetailTab(key)}>{label}</button>)}</div>
            {sessionError && <p className="fd-inline-error" role="alert">{sessionError}</p>}
            {detailTab === 'pedido' && <div className="fd-tab-panel" role="tabpanel">
              <h3 className="fd-order-title">Pedido atual ({activeItems.length} {activeItems.length === 1 ? 'item' : 'itens'})</h3>
              {categoriesInItems.length > 0 && <div className="fd-mobile-cats" role="tablist" aria-label="Filtrar itens por categoria">{['Todos', ...categoriesInItems].map(item => <button key={item} type="button" role="tab" aria-selected={orderFilter === item} aria-pressed={orderFilter === item} className={orderFilter === item ? 'is-active' : ''} onClick={() => setOrderFilter(item)}>{item}</button>)}</div>}
              {activeItems.length === 0 && <p className="fd-inline-empty">Nenhum item na comanda. {currentData.canServe ? 'Toque em Adicionar itens para começar.' : 'Aguarde os itens do pedido.'}</p>}
              {activeItems.length > 0 && filteredItems.length === 0 && <p className="fd-inline-empty">Nenhum item em {orderFilter}.</p>}
              {filteredItems.length > 0 && <ul className="fd-order-list">{filteredItems.map(item => <ItemLine key={item.id} item={item} canManage={currentData.canServe} canCancelSent={currentData.canManage} busy={sessionBusy} onQuantity={(id, quantity) => void updateItem(id, { quantity })} onNotes={(id, notes) => void updateItem(id, { notes })} onRemove={id => void removeItem(id)} onDelivered={id => void advanceItem(id, 'delivered')} onCancel={id => void advanceItem(id, 'cancelled')}/>)}</ul>}
              <div className="fd-order-totals"><div><span>Subtotal</span><strong>{money(session.itemCents)}</strong></div>{session.serviceFeePercent > 0 && <div className={session.feeWaived ? 'is-waived' : undefined}><span>Taxa de serviço ({session.serviceFeePercent}%){currentData.canManage && <button type="button" className="fd-fee-toggle" disabled={sessionBusy !== null} onClick={() => void toggleFee()}>{sessionBusy === 'fee' ? 'Salvando…' : session.feeWaived ? 'Incluir' : 'Remover'}</button>}</span><strong>{session.feeWaived ? 'Removida' : money(session.feeCents)}</strong></div>}<div className="is-total"><span>Total</span><strong>{money(session.totalCents)}</strong></div></div>
              {currentData.canServe && session.state === 'open' && draftCount > 0 && <button type="button" className="fd-pay-btn fd-send-btn" disabled={sessionBusy !== null} onClick={() => void confirmComanda()}><CheckCircle size={20}/> {sessionBusy === 'send' ? 'Confirmando…' : `Confirmar comanda (${draftCount})`}</button>}
              {currentData.canServe && session.state === 'open' && !catalogOpen && <button type="button" className="fd-add-items" onClick={() => { setCatalogOpen(true); setCatalogError(''); }}><Plus size={20}/> Adicionar itens</button>}
              {currentData.canServe && catalogOpen && <div className="fd-catalog"><div className="fd-catalog-head"><FoodSearch value={catalogQuery} onChange={setCatalogQuery} placeholder="Buscar produto no cardápio..."/><button type="button" className="fd-icon-action" aria-label="Fechar catálogo" onClick={() => setCatalogOpen(false)}><X size={17}/></button></div><div className="fd-tabs fd-catalog-cats">{['Todos', ...menuCategories].map(item => <button type="button" key={item} className={catalogCategory === item ? 'is-active' : ''} aria-pressed={catalogCategory === item} onClick={() => setCatalogCategory(item)}>{item}</button>)}</div>{catalogLoading && <p className="fd-inline-empty">Carregando cardápio…</p>}{catalogError && <p className="fd-inline-error" role="alert">{catalogError} <button type="button" className="link-button" onClick={() => void loadCatalog()}>Tentar novamente</button></p>}{!catalogLoading && !catalogError && <ul className="fd-catalog-list">{catalogVisible.map(product => <li key={product.id}><button type="button" disabled={sessionBusy !== null} onClick={() => void addItem(product)}><span className="fd-catalog-name">{product.name}</span><small>{product.category}</small><b>{money(product.priceCents)}</b></button></li>)}{catalogVisible.length === 0 && <li className="fd-inline-empty">Nenhum produto encontrado.</li>}</ul>}</div>}
              {currentData.canServe && <div className="fd-action-row"><button type="button" className="fd-action-btn" disabled={!printableItems.length} onClick={() => {setTicketIds(null);setTicketOpen(true);}}><Printer size={22}/><span>Reimprimir comanda</span></button><button type="button" className="fd-action-btn" onClick={() => setFlow('transfer')}><ArrowsLeftRight size={22}/><span>Transferir mesa</span></button><button type="button" className="fd-action-btn" onClick={() => setFlow('split')}><UsersThree size={22}/><span>Dividir conta</span></button></div>}
              {currentData.canManage && <button type="button" className="fd-pay-btn" disabled={activeItems.length === 0 || sessionBusy !== null} onClick={() => setFlow('pay')}><CreditCard size={22}/> Finalizar pagamento</button>}
              {session.state === 'awaiting_bill' && <p className="fd-bill-wait"><Clock size={16}/> Conta solicitada · aguarde o caixa.</p>}
              <p className="fd-demo-note">A taxa de serviço é a que a unidade configurou (0 quando nenhuma); nada é presumido. O pagamento é lançado pelo operador autorizado; nenhuma cobrança externa é disparada.</p>
            </div>}
            {detailTab === 'clientes' && <div className="fd-tab-panel" role="tabpanel"><dl className="fd-detail-status fd-detail-status-stack"><div><span>Pessoas na mesa</span><strong>{session.partySize ?? 'Não informado'}</strong></div><div><span>Responsável</span><strong>{session.openedBy}</strong></div><div><span>Cliente cadastrado</span><strong>{session.customerName ?? 'Não vinculado a este atendimento'}</strong></div><div><span>Observações do atendimento</span><strong>{session.notes || 'Nenhuma'}</strong></div></dl>{currentData.canManage && <FoodSessionCustomerPanel key={session.id} company={company} branchId={branchId} tableId={selectedFresh.id} sessionId={session.id} customerId={session.customerId} onLinked={(customerId,customerName) => {
                setSessionLoad(previous => previous?.context === context && previous.session?.id === session.id
                  ? { ...previous, session: { ...previous.session, customerId, customerName } } : previous);
                refreshSilent();
              }}/>}</div>}
            {detailTab === 'detalhes' && <div className="fd-tab-panel" role="tabpanel"><dl className="fd-detail-status"><div><span>Ambiente</span><strong>{selectedFresh.area}</strong></div><div><span>Capacidade</span><strong>{selectedFresh.capacity ? `${selectedFresh.capacity} pessoas` : 'Não informada'}</strong></div><div><span>Aberta às</span><strong>{clockTime(session.openedAt)}</strong></div><div><span>Tempo de ocupação</span><strong>{elapsedMinutes(session.openedAt, now)} min</strong></div></dl><h3 className="fd-history-title">Histórico</h3><ol className="fd-history-list">{session.events.map((event, index) => <li key={`${event.at}-${index}`}><time>{clockTime(event.at)}</time><span>{eventLine(event)}</span><small>{event.actor}</small></li>)}</ol>{session.eventsTruncated&&<p className="fd-inline-empty">Mostrando os 200 eventos mais recentes. Os anteriores permanecem no banco.</p>}</div>}
          </>}
          {(selectedFresh.status === 'cleaning' || selectedFresh.status === 'blocked') && <p className="fd-inline-empty">{selectedFresh.status === 'cleaning' ? 'Mesa em limpeza. Nenhum atendimento pode ser iniciado agora.' : 'Mesa bloqueada pelo restaurante. Nenhum atendimento pode ser aberto.'}</p>}
          </>}
        </> : <p className="fd-inline-empty">Toque em uma mesa para ver os detalhes.</p>}</aside>}
      </div>
      <p className="fd-real-summary"><strong>{tables.length} {tables.length === 1 ? 'mesa cadastrada' : 'mesas cadastradas'}</strong><span>{tables.filter(t => t.status === 'occupied').length} ocupadas · {tables.filter(t => t.status === 'awaiting_bill').length} aguardando conta</span></p>
    </>}
    {ticketOpen&&session&&selectedFresh&&<FoodTicketPreview itemIds={ticketIds} companyName={company.name} tableName={selectedFresh.name}
      tableArea={selectedFresh.area} session={session} onClose={()=>setTicketOpen(false)}/>}
  </>;
}
