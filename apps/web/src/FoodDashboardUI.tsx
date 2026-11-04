import { lazy, Suspense, type ReactNode } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, CaretDown, Clock, MagnifyingGlass } from '@phosphor-icons/react';
import { money, products, type FoodOrderStatus, type Order, type Product } from './food-dashboard-data';

export function FoodHeading({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <div className="fd-heading"><div><h1>{title}</h1><p>{description}</p></div>{children && <div className="fd-heading-actions">{children}</div>}</div>;
}
export function FoodMetric({ icon, label, value, change, down = false, detail }: { icon: ReactNode; label: string; value: string; change?: string; down?: boolean; detail?: ReactNode }) {
  return <article className="fd-metric"><div className="fd-metric-icon">{icon}</div><div className="fd-metric-content"><span>{label}</span><strong>{value}</strong>{change && <small className={down ? 'is-down' : ''}>{down ? <ArrowDown/> : <ArrowUp/>} {change}</small>}{detail}</div></article>;
}
export function FoodDate({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <label className="fd-date"><span className="fd-sr">Período</span><Clock size={18}/><select value={value} onChange={event => onChange(event.target.value)}><option>Hoje</option><option>7 dias</option><option>30 dias</option></select><CaretDown size={15}/></label>;
}
export function FoodSearch({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return <label className="fd-search"><MagnifyingGlass size={19}/><span className="fd-sr">{placeholder}</span><input value={value} placeholder={placeholder} onChange={event => onChange(event.target.value)}/></label>;
}
export function FoodProductImage({ product, size = 'small' }: { product: Product; size?: 'small' | 'large' }) {
  return <img className={`fd-product-image is-${size}`} src={product.image} alt="" loading="lazy"/>;
}
export function FoodOrderStatusBadge({ status }: { status: FoodOrderStatus }) {
  const labels: Record<FoodOrderStatus, string> = { waiting: 'Aguardando', preparing: 'Em preparo', ready: 'Pronto', delivery: 'A caminho', finished: 'Finalizado' };
  return <span className={`fd-badge is-${status}`}>{labels[status]}</span>;
}
export function FoodOrderItems({ order }: { order: Order }) {
  return <div className="fd-order-items">{order.items.map(item => { const product = products.find(entry => entry.id === item.product); return product ? <div className="fd-order-item" key={item.product}><FoodProductImage product={product}/><div><strong>{product.name}</strong><span>{product.description}</span></div><small>{item.quantity}</small><b>{money(product.priceCents * item.quantity)}</b></div> : null; })}</div>;
}
const LazyRevenueChart = lazy(() => import('./FoodDashboardCharts').then(module => ({ default: module.RevenueChart })));
const LazyChannelsChart = lazy(() => import('./FoodDashboardCharts').then(module => ({ default: module.ChannelsChart })));
const LazyKitchenGauge = lazy(() => import('./FoodDashboardCharts').then(module => ({ default: module.KitchenGauge })));
export function RevenueChart(props: { report?: boolean; period?: string; totalCents?: number }) { return <Suspense fallback={<div className="fd-panel fd-chart-panel" role="status">Carregando gráfico…</div>}><LazyRevenueChart {...props}/></Suspense>; }
export function ChannelsChart(props: { total?: number }) { return <Suspense fallback={<div className="fd-panel fd-channel-panel" role="status">Carregando gráfico…</div>}><LazyChannelsChart {...props}/></Suspense>; }
export function KitchenGauge() { return <Suspense fallback={<div className="fd-kitchen-gauge" role="status">Carregando…</div>}><LazyKitchenGauge/></Suspense>; }
export function FoodPanelLink({ children, onClick }: { children: ReactNode; onClick: () => void }) { return <button className="fd-panel-link" type="button" onClick={onClick}>{children}<ArrowRight size={14}/></button>; }
export function ProductById({ id }: { id: string }) { const product = products.find(item => item.id === id); return product ? <FoodProductImage product={product}/> : null; }
