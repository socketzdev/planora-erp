import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Desk as Table, UsersThree, Clock, X } from '@phosphor-icons/react';
import type { FoodTable } from './food-tables-api.mjs';
import type { FoodSession, FoodSessionItem } from './food-session-api.mjs';
import { categoryArt, itemStateLabel, tableStateLabel, elapsedMinutes } from './FoodPageShared';
import { money } from './FoodDashboardUI';

export function ItemLine({ item, canManage, busy, onQuantity, onNotes, onRemove, onDelivered, onCancel,canCancelSent }: { item: FoodSessionItem; canManage: boolean; canCancelSent:boolean; busy: string | null; onQuantity: (id: string, quantity: number) => void; onNotes: (id: string, notes: string) => void; onRemove: (id: string) => void; onDelivered: (id: string) => void; onCancel: (id: string) => void }) {
  const editable = item.state === 'draft' && canManage && busy === null;
  return <li className={`fd-order-item is-${item.state}`}><img className="fd-item-art" src={categoryArt[item.category ?? 'Outros'] ?? categoryArt.Outros} alt="" loading="lazy"/><div className="fd-order-item-main"><div className="fd-order-item-title"><strong>{item.name}</strong><span className={`fd-item-badge is-${item.state}`}>{itemStateLabel[item.state]}</span></div><small>{money(item.unitPriceCents)} cada</small>{editable && <Label className="fd-item-notes"><span className="fd-sr">Observação do item</span><Input defaultValue={item.notes} maxLength={200} placeholder="Observação (ex.: sem cebola)" onBlur={event => { const value = event.target.value.trim(); if (value !== item.notes) onNotes(item.id, value); }}/></Label>}{!editable && item.notes && <small className="fd-item-notes-static">Obs.: {item.notes}</small>}</div>
    <div className="fd-order-item-side"><div className="fd-qty">{editable ? <><Button type="button" aria-label="Diminuir quantidade" disabled={item.quantity <= 1} onClick={() => onQuantity(item.id, item.quantity - 1)} variant="ghost">−</Button><strong>{item.quantity}</strong><Button type="button" aria-label="Aumentar quantidade" disabled={item.quantity >= 99} onClick={() => onQuantity(item.id, item.quantity + 1)} variant="ghost">+</Button></> : <strong>{item.quantity}×</strong>}</div>
      <b>{money(item.unitPriceCents * item.quantity)}</b>
      {editable && <Button type="button" className="fd-icon-action" aria-label="Remover item" onClick={() => onRemove(item.id)} variant="ghost"><X size={16}/></Button>}
      {canManage && busy === null && ['sent','preparing','ready'].includes(item.state) && <Button type="button" className="fd-secondary fd-mini" onClick={() => onDelivered(item.id)} variant="ghost">Entregue</Button>}
      {canManage && busy === null && (item.state === 'draft' || (canCancelSent && (item.state === 'sent' || item.state === 'preparing'))) && <Button type="button" className="fd-icon-action is-danger" aria-label="Cancelar item" onClick={() => onCancel(item.id)} variant="ghost"><X size={16}/></Button>}
    </div></li>;
}

// Retotalização da comanda no cliente: meio centavo para cima (mesma regra da migração 0053).
export function retotalFees(session: FoodSession, itemDelta: number) {
  const itemCents = session.itemCents + itemDelta;
  const feeCents = session.feeWaived ? 0 : Math.floor((itemCents * session.serviceFeePercent + 50) / 100);
  return { itemCents, feeCents, totalCents: itemCents + feeCents };
}

export function FoodTableCard({ table, selected, now, onSelect }: { table: FoodTable; selected: boolean; now: number; onSelect: (element: HTMLButtonElement) => void }) {
  const liveState = table.status;
  const liveSession = table.session;
  return <Button type="button" aria-pressed={selected}
    className={`fd-dining-table is-${liveState}${selected ? ' is-selected' : ''}`}
    onClick={event => onSelect(event.currentTarget)} variant="ghost">
    {liveState === 'free' ? <Table size={26}/> : <UsersThree size={26} weight="fill"/>}
    <strong>{table.name}</strong>
    <small className="fd-dt-area">{table.area}</small>
    <small className="fd-dt-state">{tableStateLabel[liveState]}</small>
    {liveSession && <small className="fd-dt-elapsed"><Clock size={11}/> {elapsedMinutes(liveSession.openedAt, now)} min</small>}
    {liveSession
      ? <small className="fd-dt-meta">{liveSession.items} {liveSession.items === 1 ? 'item' : 'itens'} · {money(liveSession.totalCents)}</small>
      : <small className="fd-dt-meta">{table.capacity ? `Até ${table.capacity} pessoas` : 'Capacidade não informada'}</small>}
  </Button>;
}
