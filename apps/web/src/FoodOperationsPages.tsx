import { Button } from "@/components/ui/button";
import { useEffect, useRef, useState } from 'react';
import { Bank, ChartBar, ChartLineUp, Receipt, ShoppingCart } from '@phosphor-icons/react';
import { FoodHeading, FoodMetric, money } from './FoodDashboardUI';
import type { FoodCompany } from './food-company-access.mjs';
import { getFoodFinance, getFoodOrders, getFoodReports, type FoodOrder } from './food-insights-api.mjs';
import {readScopedInsights} from './food-insights-scope.mjs';
import {FoodCashShiftsPanel} from './FoodCashShiftsPanel';

export const methodLabel: Record<string, string> = {
  cash: 'Dinheiro', pix: 'Pix', card_credit: 'Crédito', card_debit: 'Débito', meal_voucher: 'Vale-refeição', mixed: 'Dividido',
};
const stateLabel: Record<FoodOrder['state'], string> = { open: 'Em andamento', awaiting_bill: 'Aguardando conta', closed: 'Encerrado' };
const shortDate = (iso: string) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(new Date(iso));
const fullDate = (iso: string) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const dayLabel = (date: string) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(new Date(`${date}T12:00:00`));
const feeText = (order: FoodOrder) => order.feeWaived ? 'Taxa removida'
  : order.state === 'closed' ? (order.feeCents > 0 ? 'Taxa registrada no pagamento' : 'Sem taxa de serviço')
  : order.serviceFeePercent === 0 ? 'Sem taxa de serviço' : `Taxa de ${order.serviceFeePercent}%`;

export function PeriodPicker({ days, onChange, disabled }: { days: number; onChange: (days: number) => void; disabled?: boolean }) {
  return <div className="fd-segmented" role="group" aria-label="Período">{[[7, '7 dias'], [30, '30 dias'], [90, '90 dias']].map(([value, label]) => <Button key={value} type="button" className={days === value ? 'is-active' : ''} aria-pressed={days === value} disabled={disabled} onClick={() => onChange(value as number)} variant="ghost">{label}</Button>)}</div>;
}

export function SalesChart({ series }: { series: { date: string; revenueCents: number }[] }) {
  const max = Math.max(1, ...series.map(day => day.revenueCents));
  // Em séries longas mostramos um rótulo a cada 5 ou 15 dias para não apertar o eixo.
  const step = series.length > 60 ? 15 : series.length > 14 ? 5 : 1;
  return <div className={`fd-bars${series.length > 14 ? ' is-dense' : ''}`} role="img" aria-label={`Faturamento diário dos últimos ${series.length} dias`}>{series.map((day, index) => <div className="fd-bar" key={day.date} title={`${dayLabel(day.date)}: ${money(day.revenueCents)}`}><span style={{ height: `${Math.max(2, Math.round((day.revenueCents / max) * 100))}%` }} className={day.revenueCents > 0 ? 'has-value' : ''}/><small className={step > 1 && index % step !== 0 && index !== series.length - 1 ? 'is-hidden' : ''}>{dayLabel(day.date)}</small></div>)}</div>;
}

function useInsights<T>(load: (signal: AbortSignal) => Promise<T>, deps: unknown[], scope: string, refreshMs = 0) {
  const [record, setRecord] = useState<{scope: string; data: T} | null>(null);
  const [status, setStatus] = useState<{scope: string; loading: boolean; error: string}>({scope:'',loading:true,error:''});
  const [revision,setRevision]=useState(0);
  const active=useRef(0);
  useEffect(()=>{
    const controller=new AbortController();
    const ticket=++active.current;
    let pending=false; let nextAllowed=0;
    const loadOnce=async()=>{
      if(pending||controller.signal.aborted||Date.now()<nextAllowed)return;
      pending=true;
      setStatus(previous=>({scope,loading:previous.scope!==scope||previous.loading,error:''}));
      try{
        const result=await load(controller.signal);
        if(!controller.signal.aborted&&ticket===active.current){
          setRecord({scope,data:result});
          setStatus({scope,loading:false,error:''});
          nextAllowed=Date.now()+refreshMs;
        }
      }catch{
        if(!controller.signal.aborted&&ticket===active.current){
          setStatus({scope,loading:false,error:'Não foi possível atualizar os dados.'});
          nextAllowed=Date.now()+Math.max(15000,refreshMs);
        }
      }finally{pending=false;}
    };
    void loadOnce();
    if(!refreshMs)return ()=>controller.abort();
    const timer=window.setInterval(()=>{
      if(!document.hidden&&navigator.onLine)void loadOnce();
    },refreshMs);
    const resume=()=>{
      if(!document.hidden&&navigator.onLine)void loadOnce();
    };
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('focus',resume);
    window.addEventListener('online',resume);
    return ()=>{
      controller.abort();window.clearInterval(timer);
      document.removeEventListener('visibilitychange',resume);
      window.removeEventListener('focus',resume);
      window.removeEventListener('online',resume);
    };
  },[...deps,revision]);
  // Empresa ou período mudou: nunca renderizar resultados da consulta anterior.
  const data=readScopedInsights(record,scope);
  const loading=status.scope!==scope||status.loading;
  const error=status.scope===scope?status.error:'';
  return {data,loading,error,reload:()=>setRevision(value=>value+1)};
}

function ErrorLine({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div className="fd-real-feedback is-error" role="alert">{message}<Button type="button" className="fd-secondary" onClick={onRetry} variant="ghost">Tentar novamente</Button></div>;
}

export function OrdersPage({ company }: { company: FoodCompany }) {
  const [filter, setFilter] = useState<'all' | 'active' | 'closed'>('all');
  const { data, loading, error, reload } = useInsights(signal => getFoodOrders(fetch, company, 100, signal), [company], `${company.tenantId}:${company.id}:orders`, 12000);
  const orders = (data ?? []).filter(order => filter === 'all' || (filter === 'active' ? order.state !== 'closed' : order.state === 'closed'));
  const active = (data ?? []).filter(order => order.state !== 'closed').length;
  return <><FoodHeading title="Pedidos" description={`Atendimentos de ${company.name}.`}/>
    {loading && <section className="fd-panel fd-real-empty" role="status">Carregando pedidos…</section>}
    {error && <ErrorLine message={error} onRetry={reload}/>}
    {data && <>
      <div className="fd-segmented" role="group" aria-label="Filtrar pedidos">{[['all', 'Todos'], ['active', 'Em andamento'], ['closed', 'Encerrados']].map(([value, label]) => <Button key={value} type="button" className={filter === value ? 'is-active' : ''} aria-pressed={filter === value} onClick={() => setFilter(value as typeof filter)} variant="ghost">{label}</Button>)}</div>
      <p className="fd-real-summary"><strong>{active} {active === 1 ? 'atendimento em andamento' : 'atendimentos em andamento'}</strong><span>{data.length} pedidos recentes carregados.</span></p>
      {orders.length === 0 ? <section className="fd-panel fd-real-empty"><span className="fd-metric-icon"><Receipt size={22}/></span><h2>Nenhum pedido neste filtro</h2><p>Abra um atendimento em Mesas para gerar o primeiro pedido.</p></section>
        : <ul className="fd-inset-list">{orders.map(order => <li className="fd-inset-row" key={order.id}>
          <div className="fd-inset-main"><strong>{order.tableName}</strong><small>{order.branchName}{order.area ? ` · ${order.area}` : ''} · aberto {fullDate(order.openedAt)}</small></div>
          <div className="fd-inset-side"><span className={`fd-item-badge is-${order.state === 'closed' ? 'delivered' : order.state === 'awaiting_bill' ? 'is-draft' : 'sent'}`}>{stateLabel[order.state]}</span><b>{money(order.totalCents)}</b><small>{order.state === 'closed' && order.method ? methodLabel[order.method] ?? order.method : feeText(order)}</small></div>
        </li>)}</ul>}
    </>}
  </>;
}

export function FinancePage({ company }: { company: FoodCompany }) {
  const [days, setDays] = useState(30);
  const { data, loading, error, reload } = useInsights(signal => getFoodFinance(fetch, company, days, signal), [company, days], `${company.tenantId}:${company.id}:finance:${days}`, 30000);
  return <><FoodHeading title="Financeiro" description="Lançamentos manuais do caixa, sem conciliação com adquirentes."><PeriodPicker days={days} onChange={setDays} disabled={loading}/></FoodHeading>
    <FoodCashShiftsPanel company={company}/>
    {loading && <section className="fd-panel fd-real-empty" role="status">Carregando recebimentos…</section>}
    {error && <ErrorLine message={error} onRetry={reload}/>}
    {data && <>
      <div className="fd-metric-grid"><FoodMetric icon={<Bank/>} label="Lançado no caixa" value={money(data.totals.revenueCents)} detail={<small className="fd-metric-detail">últimos {days} dias</small>}/><FoodMetric icon={<Receipt/>} label="Atendimentos fechados" value={String(data.totals.orders)}/><FoodMetric icon={<ChartLineUp/>} label="Ticket médio" value={money(data.totals.ticketCents)}/><FoodMetric icon={<ChartBar/>} label="Taxa de serviço" value={money(data.totals.feeCents)}/></div>
      <div className="fd-overview-charts">
        <section className="fd-panel"><div className="fd-panel-heading"><h2><span className="fd-panel-icon"><ChartBar size={18}/></span>Por forma de pagamento</h2></div>
          {data.methods.length === 0 ? <p className="fd-inline-empty">Nenhum pagamento no período.</p> : <ul className="fd-inset-list">{data.methods.map(item => <li className="fd-inset-row" key={item.method}><div className="fd-inset-main"><strong>{methodLabel[item.method] ?? item.method}</strong><small>{item.orders} {item.orders === 1 ? 'recebimento' : 'recebimentos'}</small></div><div className="fd-inset-side"><b>{money(item.amountCents)}</b></div></li>)}</ul>}
        </section>
        <section className="fd-panel"><div className="fd-panel-heading"><h2><span className="fd-panel-icon"><Receipt size={18}/></span>Recebimentos</h2></div>
          {data.payments.length === 0 ? <p className="fd-inline-empty">Nenhum pagamento registrado no período.</p> : <ul className="fd-inset-list is-scroll">{data.payments.map(payment => <li className="fd-inset-row" key={payment.id}><div className="fd-inset-main"><strong>{payment.tableName}</strong><small>{fullDate(payment.createdAt)} · {payment.receivedBy}</small></div><div className="fd-inset-side"><b>{money(payment.amountCents)}</b><small>{payment.method === 'mixed' && payment.parts?.length ? payment.parts.map(part => `${methodLabel[part.method] ?? part.method} ${money(part.amountCents)}`).join(' · ') : methodLabel[payment.method] ?? payment.method}{payment.feeCents > 0 ? ` · taxa ${money(payment.feeCents)}` : ''}</small></div></li>)}</ul>}
        </section>
      </div>
    </>}
  </>;
}

export function ReportsPage({ company }: { company: FoodCompany }) {
  const [days, setDays] = useState(30);
  const { data, loading, error, reload } = useInsights(signal => getFoodReports(fetch, company, days, signal), [company, days], `${company.tenantId}:${company.id}:reports:${days}`, 45000);
  return <><FoodHeading title="Relatórios" description="Vendas registradas no sistema, sem confirmação automática do banco ou adquirente."><PeriodPicker days={days} onChange={setDays} disabled={loading}/></FoodHeading>
    {loading && <section className="fd-panel fd-real-empty" role="status">Calculando relatórios…</section>}
    {error && <ErrorLine message={error} onRetry={reload}/>}
    {data && <>
      <div className="fd-metric-grid"><FoodMetric icon={<ChartLineUp/>} label="Total registrado" value={money(data.totals.revenueCents)} detail={<small className="fd-metric-detail">últimos {days} dias</small>}/><FoodMetric icon={<ShoppingCart/>} label="Pedidos" value={String(data.totals.orders)}/><FoodMetric icon={<ChartBar/>} label="Ticket médio" value={money(data.totals.ticketCents)}/></div>
      <section className="fd-panel fd-chart-panel"><div className="fd-panel-heading"><h2><span className="fd-panel-icon"><ChartBar size={18}/></span>Vendas registradas por dia</h2></div>{data.totals.orders === 0 ? <p className="fd-inline-empty">Nenhuma venda registrada no período.</p> : <SalesChart series={data.series}/>}</section>
      <div className="fd-overview-bottom">
        <section className="fd-panel"><div className="fd-panel-heading"><h2><span className="fd-panel-icon"><ChartBar size={18}/></span>Produtos mais vendidos</h2></div>{data.topProducts.length === 0 ? <p className="fd-inline-empty">Nenhum item vendido no período.</p> : <ul className="fd-inset-list">{data.topProducts.map(product => <li className="fd-inset-row" key={product.name}><div className="fd-inset-main"><strong>{product.name}</strong><small>{product.quantity} {product.quantity === 1 ? 'unidade' : 'unidades'}</small></div><div className="fd-inset-side"><b>{money(product.revenueCents)}</b></div></li>)}</ul>}</section>
        <section className="fd-panel"><div className="fd-panel-heading"><h2><span className="fd-panel-icon"><Bank size={18}/></span>Formas de pagamento</h2></div>{data.methods.length === 0 ? <p className="fd-inline-empty">Nenhum pagamento no período.</p> : <ul className="fd-inset-list">{data.methods.map(item => <li className="fd-inset-row" key={item.method}><div className="fd-inset-main"><strong>{methodLabel[item.method] ?? item.method}</strong><small>{item.orders} {item.orders === 1 ? 'recebimento' : 'recebimentos'}</small></div><div className="fd-inset-side"><b>{money(item.amountCents)}</b></div></li>)}</ul>}</section>
      </div>
    </>}
  </>;
}

export function RecentOrders({ orders, loading }: { orders: FoodOrder[]; loading: boolean }) {
  if (loading) return <p className="fd-inline-empty">Carregando…</p>;
  if (orders.length === 0) return <p className="fd-inline-empty">Nenhum pedido registrado ainda.</p>;
  return <ul className="fd-inset-list">{orders.map(order => <li className="fd-inset-row" key={order.id}><div className="fd-inset-main"><strong>{order.tableName}</strong><small>{shortDate(order.openedAt)} · {stateLabel[order.state]}</small></div><div className="fd-inset-side"><b>{money(order.totalCents)}</b></div></li>)}</ul>;
}

export function PaymentsByMethod({ methods }: { methods: { method: string; amountCents: number; orders: number }[] }) {
  const total = methods.reduce((sum, item) => sum + item.amountCents, 0);
  if (total === 0) return <p className="fd-inline-empty">Nenhum pagamento lançado ainda.</p>;
  return <ul className="fd-inset-list">{methods.map(item => <li className="fd-inset-row" key={item.method}><div className="fd-inset-main"><strong>{methodLabel[item.method] ?? item.method}</strong><small>{Math.round((item.amountCents / total) * 100)}% do total</small></div><div className="fd-inset-side"><b>{money(item.amountCents)}</b></div></li>)}</ul>;
}

export function TopProducts({ products }: { products: { name: string; quantity: number; revenueCents: number }[] }) {
  if (products.length === 0) return <p className="fd-inline-empty">Nenhum item vendido ainda.</p>;
  return <ul className="fd-inset-list">{products.map(product => <li className="fd-inset-row" key={product.name}><div className="fd-inset-main"><strong>{product.name}</strong><small>{product.quantity} un.</small></div><div className="fd-inset-side"><b>{money(product.revenueCents)}</b></div></li>)}</ul>;
}
