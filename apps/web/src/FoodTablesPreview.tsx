import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { advanceTable, countTables, exampleTables, filterTables, type ExampleTable, type TableStatus } from './food-tables-preview.mjs';
import './food-tables-preview.css';

type IconName = 'dashboard' | 'orders' | 'table' | 'menu' | 'wallet' | 'chart' | 'settings' | 'search' | 'plus' | 'users' | 'clock' | 'arrow' | 'chevron' | 'close' | 'check' | 'spark';
function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    dashboard: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
    orders: <><path d="M5 4h14v16l-3-2-4 2-4-2-3 2V4Z"/><path d="M8 8h8M8 12h8"/></>,
    table: <><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M9 10v9"/></>,
    menu: <><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></>,
    wallet: <><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 9h18M16 14h2"/></>,
    chart: <><path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a8 8 0 0 0 0-6l1-1.5-2-2-1.5 1a8 8 0 0 0-6 0l-1.5-1-2 2L8.4 9a8 8 0 0 0 0 6l-1 1.5 2 2 1.5-1a8 8 0 0 0 6 0l1.5 1 2-2-1-1.5Z" transform="translate(-2 0)"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m16.2 16.2 4.2 4.2"/></>,
    plus: <path d="M12 5v14M5 12h14"/>,
    users: <><circle cx="9" cy="8" r="3"/><path d="M3.5 19v-1.5A4.5 4.5 0 0 1 8 13h2a4.5 4.5 0 0 1 4.5 4.5V19M16 5.5a3 3 0 0 1 0 5.8M17 13a4 4 0 0 1 3.5 4v2"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    arrow: <><path d="M5 12h14M14 7l5 5-5 5"/></>,
    chevron: <path d="m9 18 6-6-6-6"/>, close: <path d="m6 6 12 12M18 6 6 18"/>,
    check: <path d="m5 12 4 4L19 6"/>,
    spark: <><path d="M12 2v20M2 12h20M5 5l14 14M19 5 5 19"/></>,
  };
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

const statusLabels: Record<TableStatus, string> = { free: 'Livre', occupied: 'Ocupada', bill: 'Conta solicitada' };
const currency = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const tableNumber = (number: number) => String(number).padStart(2, '0');
const navigation: { label: string; icon: IconName; active?: boolean }[] = [
  { label: 'Visão geral', icon: 'dashboard' }, { label: 'Pedidos', icon: 'orders' }, { label: 'Mesas e comandas', icon: 'table', active: true },
  { label: 'Cardápio', icon: 'menu' }, { label: 'Caixa', icon: 'wallet' }, { label: 'Relatórios', icon: 'chart' },
];

function NewTableDialog({ tables, onClose, onCreate }: { tables: ExampleTable[]; onClose: () => void; onCreate: (table: ExampleTable) => void }) {
  const [number, setNumber] = useState(''); const [seats, setSeats] = useState('4'); const [area, setArea] = useState<ExampleTable['area']>('Salão'); const [error, setError] = useState('');
  const firstInput = useRef<HTMLInputElement>(null); const dialog = useRef<HTMLElement>(null);
  useEffect(() => {
    firstInput.current?.focus();
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
      if (event.key !== 'Tab') return;
      const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled)') ?? []);
      if (!controls.length) return;
      const first = controls[0]; const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', handle); return () => window.removeEventListener('keydown', handle);
  }, [onClose]);
  function create(event: FormEvent) {
    event.preventDefault();
    const parsed = Number(number); const capacity = Number(seats);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 999 || !Number.isInteger(capacity) || capacity < 1 || capacity > 20) return setError('Informe um número de mesa e uma capacidade válidos.');
    if (tables.some(table => table.number === parsed)) return setError('Já existe uma mesa com esse número na prévia.');
    onCreate({ number: parsed, seats: capacity, area, status: 'free', guests: 0, elapsed: '', server: '', totalCents: 0, items: [] });
  }
  return <div className="food-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><section ref={dialog} className="food-modal" role="dialog" aria-modal="true" aria-labelledby="food-new-title"><div className="food-modal-header"><div><p className="food-overline">PRÉVIA INTERATIVA</p><h2 id="food-new-title">Adicionar mesa</h2></div><button className="food-icon-button" type="button" aria-label="Fechar" onClick={onClose}><Icon name="close"/></button></div><p className="food-modal-description">Crie uma mesa de exemplo para experimentar a tela.</p><form onSubmit={create}><label htmlFor="food-new-number">Número da mesa</label><input ref={firstInput} id="food-new-number" inputMode="numeric" type="number" min="1" max="999" value={number} onChange={event => setNumber(event.target.value)} placeholder="Ex.: 13" required/><div className="food-modal-fields"><div><label htmlFor="food-new-seats">Lugares</label><input id="food-new-seats" type="number" min="1" max="20" value={seats} onChange={event => setSeats(event.target.value)} required/></div><div><label htmlFor="food-new-area">Ambiente</label><select id="food-new-area" value={area} onChange={event => setArea(event.target.value as ExampleTable['area'])}><option>Salão</option><option>Varanda</option></select></div></div>{error && <p className="food-modal-error" role="alert">{error}</p>}<div className="food-modal-actions"><button type="button" className="food-secondary" onClick={onClose}>Cancelar</button><button type="submit" className="food-primary">Adicionar mesa</button></div></form></section></div>;
}

function TableDetails({ table, onAdvance, onClose, sheet = false }: { table: ExampleTable | null; onAdvance: () => void; onClose: () => void; sheet?: boolean }) {
  const panel = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!sheet) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
      if (event.key !== 'Tab') return;
      const controls = Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]') ?? []);
      if (!controls.length) return;
      const first = controls[0]; const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', handle);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', handle); };
  }, [sheet, onClose]);

  const action = table?.status === 'free' ? 'Abrir mesa' : table?.status === 'occupied' ? 'Solicitar conta' : 'Liberar mesa';
  const content = <>
    {sheet && <div className="food-sheet-top"><span aria-hidden="true"/><button ref={closeButton} className="food-sheet-close" type="button" aria-label="Fechar detalhes" onClick={onClose}><Icon name="close" size={18}/></button></div>}
    {table ? <><div className="food-detail-heading"><div><span className="food-overline">MESA SELECIONADA</span><h2 id={sheet ? 'food-detail-title' : undefined}>Mesa {tableNumber(table.number)}</h2><p>{table.area} · {table.seats} lugares</p></div><span className={`food-status is-${table.status}`}><span/>{statusLabels[table.status]}</span></div><div className="food-detail-rule"/>
      {table.status === 'free' ? <div className="food-detail-free"><span className="food-free-icon"><Icon name="check" size={22}/></span><strong>Pronta para receber</strong><p>Esta mesa está livre no exemplo.</p></div> : <><div className="food-detail-info"><div><span><Icon name="users" size={17}/> Pessoas</span><strong>{table.guests}</strong></div><div><span><Icon name="clock" size={17}/> Tempo de mesa</span><strong>{table.elapsed}</strong></div><div><span>Responsável</span><strong>{table.server}</strong></div></div><div className="food-detail-rule"/><div className="food-order-heading"><strong>Resumo da comanda</strong><span>Exemplo</span></div>{table.items.length ? <div className="food-order-items">{table.items.map(item => <div key={item.name}><span><b>{item.quantity}×</b> {item.name}</span><strong>{currency(item.totalCents)}</strong></div>)}</div> : <p className="food-order-empty">Os itens da comanda aparecerão aqui.</p>}<div className="food-order-total"><span>Total de exemplo</span><strong>{currency(table.totalCents)}</strong></div></>}
      <div className="food-detail-actions"><button type="button" className="food-detail-primary" onClick={onAdvance}>{action}<Icon name="arrow" size={17}/></button><p>Alterações valem apenas nesta prévia.</p></div></> : <div className="food-detail-empty">Selecione uma mesa para consultar os detalhes.</div>}
  </>;
  return sheet ? <div className="food-sheet-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><section ref={panel} className="food-detail food-detail-sheet" role="dialog" aria-modal="true" aria-labelledby="food-detail-title">{content}</section></div> : <aside className="food-detail" aria-label="Detalhes da mesa selecionada">{content}</aside>;
}

export default function FoodTablesPreview() {
  const [tables, setTables] = useState<ExampleTable[]>(() => exampleTables.map(table => ({ ...table, items: [...table.items] })));
  const [status, setStatus] = useState<TableStatus | 'all'>('all'); const [area, setArea] = useState<ExampleTable['area'] | 'all'>('all');
  const [query, setQuery] = useState(''); const [selected, setSelected] = useState(1); const [showNew, setShowNew] = useState(false);
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  const [showDetails, setShowDetails] = useState(false);
  const tableTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const handle = (event: MediaQueryListEvent) => { setIsMobile(event.matches); if (!event.matches) setShowDetails(false); };
    media.addEventListener('change', handle);
    return () => media.removeEventListener('change', handle);
  }, []);
  const counts = useMemo(() => countTables(tables), [tables]);
  const visible = useMemo(() => filterTables(tables, { query, status, area }), [tables, query, status, area]);
  const current = visible.find(table => table.number === selected) ?? visible[0] ?? null;
  const createButton = useRef<HTMLButtonElement>(null);
  const closeDialog = useCallback(() => { setShowNew(false); requestAnimationFrame(() => createButton.current?.focus()); }, []);
  const closeDetails = useCallback(() => { setShowDetails(false); requestAnimationFrame(() => tableTrigger.current?.focus()); }, []);
  const advanceCurrent = () => {
    if (!current) return;
    const next = advanceTable(current);
    setTables(previous => previous.map(table => table.number === current.number ? advanceTable(table) : table));
    if (isMobile && status !== 'all' && next.status !== status) closeDetails();
  };
  const metrics: { label: string; value: number; tone: string; detail: string }[] = [
    { label: 'Total de mesas', value: counts.total, tone: 'neutral', detail: 'No estabelecimento' },
    { label: 'Livres', value: counts.free, tone: 'free', detail: 'Prontas para receber' },
    { label: 'Ocupadas', value: counts.occupied, tone: 'occupied', detail: 'Em atendimento' },
    { label: 'Conta solicitada', value: counts.bill, tone: 'bill', detail: 'Aguardando fechamento' },
  ];
  const tabs: { value: TableStatus | 'all'; label: string; count: number }[] = [
    { value: 'all', label: 'Todas', count: counts.total }, { value: 'free', label: 'Livres', count: counts.free },
    { value: 'occupied', label: 'Ocupadas', count: counts.occupied }, { value: 'bill', label: 'Conta solicitada', count: counts.bill },
  ];
  return <div className="food-preview">
    <aside className="food-sidebar"><div className="food-logo"><span className="food-logo-mark"><Icon name="spark" size={18}/></span><span>planora</span><span className="food-logo-product">food</span><span className="food-mobile-demo">Prévia · dados fictícios</span></div>
      <div className="food-workspace"><span className="food-workspace-icon">C</span><span className="food-workspace-copy"><strong>Cantina da Serra</strong><small>Estabelecimento exemplo</small></span><Icon name="chevron" size={15}/></div>
      <div className="food-sidebar-label">MENU PRINCIPAL</div><nav className="food-navigation" aria-label="Navegação de exemplo">{navigation.map(item => item.active ? <span key={item.label} aria-current="page" className="food-nav-item is-active"><Icon name={item.icon}/><span>{item.label}</span></span> : <span key={item.label} className="food-nav-item is-muted" aria-disabled="true"><Icon name={item.icon}/><span>{item.label}</span></span>)}</nav>
      <div className="food-sidebar-bottom"><div className="food-divider"/><span className="food-nav-item is-muted" aria-disabled="true"><Icon name="settings"/><span>Configurações</span></span><div className="food-user"><span className="food-user-avatar">J</span><span><strong>Jonas</strong><small>Conta de demonstração</small></span><Icon name="chevron" size={16}/></div></div>
    </aside>
    <div className="food-main"><header className="food-topbar"><div className="food-breadcrumb">Planora Food <span>/</span> <strong>Mesas e comandas</strong></div><div className="food-topbar-right"><span className="food-demo-tag"><span/> Prévia com dados de exemplo</span><span className="food-top-avatar">J</span></div></header>
      <main className="food-content"><div className="food-title-row"><div><div className="food-section-name"><span/> ATENDIMENTO</div><h1>Mesas</h1><p>Acompanhe o salão e cuide de cada atendimento.</p></div><button ref={createButton} className="food-primary food-add" type="button" onClick={() => setShowNew(true)}><Icon name="plus" size={19}/> Nova mesa</button></div>
        <section className="food-metrics" aria-label="Resumo das mesas">{metrics.map(metric => <div className="food-metric" key={metric.label}><div className="food-metric-top"><span>{metric.label}</span><span className={`food-metric-symbol is-${metric.tone}`}>{metric.tone === 'neutral' ? <Icon name="table" size={17}/> : <span/>}</span></div><div className="food-metric-value">{String(metric.value).padStart(2, '0')}</div><small>{metric.detail}</small></div>)}</section>
        <div className="food-section-heading"><div><h2>Visão do salão</h2><p>Encontre uma mesa e acompanhe o atendimento.</p></div><span className="food-live-note"><span/> Prévia do ambiente</span></div>
        <div className="food-tools"><div className="food-status-tabs" role="group" aria-label="Filtrar por situação">{tabs.map(tab => <button type="button" key={tab.value} aria-pressed={status === tab.value} className={status === tab.value ? 'is-active' : ''} onClick={() => setStatus(tab.value)}>{tab.value === 'bill' ? <><span className="food-tab-full">Conta solicitada</span><span className="food-tab-short">Conta</span></> : tab.label}<span className="food-tab-count">{tab.count}</span></button>)}</div><div className="food-tool-fields"><label className="food-search"><Icon name="search" size={18}/><span className="food-sr-only">Buscar mesa</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder={isMobile ? 'Buscar...' : 'Buscar mesa...'}/></label><label className="food-area-select"><span className="food-sr-only">Ambiente</span><select value={area} onChange={event => setArea(event.target.value as ExampleTable['area'] | 'all')}><option value="all">{isMobile ? 'Ambientes' : 'Todos os ambientes'}</option><option value="Salão">Salão</option><option value="Varanda">Varanda</option></select></label></div></div>
        <div className="food-layout"><section className="food-floor" aria-label="Mesas do estabelecimento"><div className="food-floor-heading"><div><span className="food-floor-icon"><Icon name="table" size={17}/></span><strong>{area === 'all' ? 'Todas as mesas' : area}</strong><span className="food-floor-count">{visible.length} {visible.length === 1 ? 'mesa' : 'mesas'}</span></div><span className="food-floor-caption">Selecione uma mesa para ver mais</span></div>
          {visible.length ? <div className="food-table-grid">{visible.map(table => { const active = current?.number === table.number && (!isMobile || showDetails); return <button key={table.number} type="button" className={`food-table-card is-${table.status}${active ? ' is-selected' : ''}`} onClick={event => { setSelected(table.number); if (isMobile) { tableTrigger.current = event.currentTarget; setShowDetails(true); } }} aria-pressed={active}><div className="food-card-top"><span className="food-card-icon"><Icon name="table" size={18}/></span><span className={`food-status is-${table.status}`}><span/>{statusLabels[table.status]}</span></div><div className="food-card-name">Mesa {tableNumber(table.number)}</div><div className="food-card-subtitle">{table.status === 'free' ? `${table.seats} lugares · ${table.area}` : `${table.guests} ${table.guests === 1 ? 'pessoa' : 'pessoas'} · ${table.area}`}</div><div className="food-card-footer">{table.status === 'free' ? <span className="food-card-available">Pronta para receber</span> : <><span><Icon name="clock" size={15}/> {table.elapsed}</span><strong>{currency(table.totalCents)}</strong></>}</div></button>; })}</div> : <div className="food-empty"><Icon name="search" size={25}/><strong>Nenhuma mesa encontrada</strong><p>Experimente mudar a busca ou os filtros.</p><button type="button" onClick={() => { setQuery(''); setStatus('all'); setArea('all'); }}>Limpar filtros</button></div>}
        </section>{!isMobile && <TableDetails table={current} onAdvance={advanceCurrent} onClose={closeDetails}/>}</div>
        <p className="food-preview-footnote">Prévia visual com dados fictícios. As alterações não são salvas.</p>
      </main>
    </div>{isMobile && showDetails && current && <TableDetails table={current} onAdvance={advanceCurrent} onClose={closeDetails} sheet/>}{showNew && <NewTableDialog tables={tables} onClose={closeDialog} onCreate={table => { setTables(previous => [...previous, table].sort((a, b) => a.number - b.number)); setSelected(table.number); setStatus('all'); setArea('all'); setQuery(''); closeDialog(); }}/>}</div>;
}
