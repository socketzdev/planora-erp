import { money } from './FoodDashboardUI';
import type { FoodCompany } from './food-company-access.mjs';
import { type FoodTable } from './food-tables-api.mjs';
import { type FoodSession, type FoodSessionItem } from './food-session-api.mjs';
import { type FoodProduct } from './food-products-api.mjs';

export type CompanyPageProps = { company: FoodCompany };
export type TableResult = { context: string; tables: FoodTable[]; canManage: boolean; canServe:boolean };
export type MenuResult = { context: string; products: FoodProduct[]; canManage: boolean };
export type SessionLoad = { context: string; tableId: string; session: FoodSession | null };
export const categoryArt: Record<string, string> = { Pizzas: '/images/food/pizza-calabresa.webp', Lanches: '/images/food/hamburguer.webp', 'Porções': '/images/food/batatas.webp', Bebidas: '/images/food/refrigerante.webp', Sobremesas: '/images/food/pizza-margherita.webp', Outros: '/images/food/pizza-queijos.webp' };
export const menuCategories = ['Pizzas', 'Lanches', 'Porções', 'Bebidas', 'Sobremesas', 'Outros'];
export const tableStateLabel: Record<FoodTable['status'], string> = { free: 'Livre', occupied: 'Ocupada', awaiting_bill: 'Aguardando conta', cleaning: 'Em limpeza', blocked: 'Bloqueada' };
export const itemStateLabel: Record<FoodSessionItem['state'], string> = { draft: 'Rascunho', sent: 'Na comanda', preparing: 'Em preparo', ready: 'Pronto', delivered: 'Entregue', cancelled: 'Cancelado' };
export const byFirst = <T extends { area?: string; category?: string }>(items: T[], key: 'area' | 'category') => {
  const seen = new Set<string>(); const out: string[] = [];
  for (const item of items) { const value = item[key]; if (value && !seen.has(value)) { seen.add(value); out.push(value); } }
  return out;
};
export const activeItemsSafe = (s: FoodSession | null): FoodSessionItem[] => s?.items.filter(item => item.state !== 'cancelled') ?? [];
export const elapsedMinutes = (iso: string, now: number) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
export const clockTime = (iso: string) => new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
export const eventText: Record<string, (details: Record<string, unknown>) => string> = {
  opened: () => 'Atendimento iniciado',
  item_added: details => `Item adicionado${typeof details.quantity === 'number' ? ` (quantidade: ${details.quantity})` : ''}`,
  item_updated: details => `Item atualizado${typeof details.quantity === 'number' ? ` para ${details.quantity}` : ''}`,
  item_removed: () => 'Item removido',
  items_sent: details => `Itens confirmados para comanda${typeof details.sent === 'number' ? ` (${details.sent} ${details.sent === 1 ? 'item' : 'itens'})` : ''}`,
  item_preparing: () => 'Item em preparo',
  item_ready: () => 'Item pronto para servir',
  item_delivered: () => 'Item entregue à mesa',
  item_cancelled: () => 'Item cancelado',
  bill_requested: () => 'Conta solicitada',
  fee_waived: details => `Taxa de serviço removida${typeof details.feeCents === 'number' ? ` (${money(details.feeCents)})` : ''}`,
  fee_restored: () => 'Taxa de serviço restaurada',
  customer_linked: () => 'Cliente associado ao atendimento',
  customer_unlinked: () => 'Cliente removido do atendimento',
};
export const eventLine = (event: FoodSession['events'][number]) => (eventText[event.event] ?? (() => 'Movimentação registrada'))(event.details ?? {});
