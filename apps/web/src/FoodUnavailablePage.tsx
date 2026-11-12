import { ChartBar, ChartLineUp, Desk as Table, ShoppingCart } from '@phosphor-icons/react';
import { FoodHeading, FoodMetric } from './FoodDashboardUI';

export function UnavailablePage({ section, companyName }: { section: string; companyName: string }) {
  return <><FoodHeading title={section} description={`Acompanhe as informações de ${companyName}.`}/><div className="fd-metric-grid"><FoodMetric icon={<ChartLineUp/>} label="Faturamento" value="—"/><FoodMetric icon={<ShoppingCart/>} label="Pedidos" value="—"/><FoodMetric icon={<ChartBar/>} label="Ticket médio" value="—"/><FoodMetric icon={<Table/>} label="Mesas" value="—"/></div><section className="fd-panel fd-unavailable"><span className="fd-metric-icon"><ChartBar size={22}/></span><h2>Dados operacionais ainda indisponíveis</h2><p>Esta seção ainda não faz parte da operação. Nenhum valor é estimado ou simulado.</p></section></>;
}
