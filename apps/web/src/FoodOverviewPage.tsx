import { useEffect, useState } from 'react';
import { ChartBar, ChartLineUp, Desk as Table, ForkKnife, ShoppingCart } from '@phosphor-icons/react';
import { FoodHeading, FoodMetric, money } from './FoodDashboardUI';
import { PaymentsByMethod, RecentOrders, SalesChart, TopProducts } from './FoodOperationsPages';
import { getFoodOrders, getFoodReports, type FoodOrder } from './food-insights-api.mjs';
import { getFoodSummary } from './food-tables-api.mjs';
import type { CompanyPageProps } from './FoodPageShared';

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
    <div className="fd-section-heading"><div><span className="fd-section-eyebrow">OPERAÇÃO</span><h2>Resumo de hoje</h2></div><p>Movimentação registrada e ocupação do salão.</p></div>
    <div className="fd-metric-grid">
      <FoodMetric icon={<ChartLineUp/>} label="Registrado hoje" value={summary ? money(summary.todayRevenueCents) : '—'} detail={summary ? <small className="fd-metric-detail">registros manuais do caixa; não conciliados</small> : undefined}/>
      <FoodMetric icon={<ShoppingCart/>} label="Pedidos hoje" value={summary ? String(summary.todayOrders) : '—'}/>
      <FoodMetric icon={<ChartBar/>} label="Ticket médio" value={summary ? money(summary.todayTicketCents) : '—'}/>
      <FoodMetric icon={<Table/>} label="Mesas ocupadas" value={occupied} detail={summary ? <small className="fd-metric-detail">{summary.awaitingBill} {summary.awaitingBill === 1 ? 'mesa aguarda' : 'mesas aguardam'} conta</small> : <small className="fd-metric-detail">sem dados</small>}/>
    </div>
    <div className="fd-section-heading"><div><span className="fd-section-eyebrow">DESEMPENHO</span><h2>Últimos 7 dias</h2></div><p>Vendas registradas e formas de pagamento.</p></div>
    <div className="fd-overview-charts">
      <section className="fd-panel fd-chart-panel"><div className="fd-panel-heading"><h2><span className="fd-panel-icon"><ChartBar size={18}/></span>Vendas registradas nos últimos 7 dias</h2></div>{report && report.totals.orders > 0 ? <SalesChart series={report.series}/> : <div className="fd-company-placeholder is-chart"><span>{loading ? 'Carregando…' : 'Nenhuma venda registrada nos últimos 7 dias.'}</span></div>}</section>
      <section className="fd-panel fd-channel-panel"><div className="fd-panel-heading"><h2><span className="fd-panel-icon"><ChartLineUp size={18}/></span>Formas de pagamento</h2></div>{report ? <PaymentsByMethod methods={report.methods}/> : <p className="fd-inline-empty">{loading ? 'Carregando…' : 'Sem dados.'}</p>}</section>
    </div>
    <div className="fd-section-heading"><div><span className="fd-section-eyebrow">ACOMPANHAMENTO</span><h2>Detalhes da operação</h2></div><p>Pedidos, produtos e resumo do período.</p></div>
    <div className="fd-overview-bottom">
      <section className="fd-panel"><div className="fd-panel-heading"><h2><span className="fd-panel-icon"><ShoppingCart size={18}/></span>Pedidos recentes</h2></div><RecentOrders orders={orders ?? []} loading={loading}/></section>
      <section className="fd-panel"><div className="fd-panel-heading"><h2><span className="fd-panel-icon"><ForkKnife size={18}/></span>Produtos mais vendidos</h2></div>{report ? <TopProducts products={report.topProducts}/> : <p className="fd-inline-empty">{loading ? 'Carregando…' : 'Sem dados.'}</p>}</section>
      <section className="fd-panel"><div className="fd-panel-heading"><h2><span className="fd-panel-icon"><ChartBar size={18}/></span>Resumo dos 7 dias</h2></div>{report ? <ul className="fd-inset-list"><li className="fd-inset-row"><div className="fd-inset-main"><strong>Total registrado</strong><small>{report.totals.orders} pedidos pagos</small></div><div className="fd-inset-side"><b>{money(report.totals.revenueCents)}</b></div></li><li className="fd-inset-row"><div className="fd-inset-main"><strong>Ticket médio</strong><small>por pedido pago</small></div><div className="fd-inset-side"><b>{money(report.totals.ticketCents)}</b></div></li><li className="fd-inset-row"><div className="fd-inset-main"><strong>Mesas aguardando conta</strong><small>neste momento</small></div><div className="fd-inset-side"><b>{awaiting}</b></div></li></ul> : <p className="fd-inline-empty">{loading ? 'Carregando…' : 'Sem dados.'}</p>}</section>
    </div>
  </>;
}
