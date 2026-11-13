import { useState, type ReactNode } from 'react';
import { ArrowLeft, Bank, CreditCard, Minus, Plus, DeviceMobile, ForkKnife, Receipt } from '@phosphor-icons/react';
import { money } from './FoodDashboardUI';
import type { FoodCompany } from './food-company-access.mjs';
import { closeFoodSession, closeFoodSessionSplit, transferFoodSession, type FoodPaymentMethod, type FoodCloseResult } from './food-session-api.mjs';
import type { FoodTable } from './food-tables-api.mjs';
import { splitCents } from './food-split-cents.mjs';

const methods: { key: FoodPaymentMethod; label: string; icon: ReactNode }[] = [
  { key: 'cash', label: 'Dinheiro', icon: <Bank size={22}/> },
  { key: 'pix', label: 'Pix', icon: <DeviceMobile size={22}/> },
  { key: 'card_debit', label: 'Débito', icon: <CreditCard size={22}/> },
  { key: 'card_credit', label: 'Crédito', icon: <CreditCard size={22}/> },
  { key: 'meal_voucher', label: 'Vale', icon: <Receipt size={22}/> },
];

export function PayPanel({ company, branchId, tableId, sessionId, tableName, totalCents, onBack, onDone }: {
  company: FoodCompany; branchId: string; tableId: string; sessionId: string; tableName: string; totalCents: number;
  onBack: () => void; onDone: (result: FoodCloseResult) => void;
}) {
  const [method, setMethod] = useState<FoodPaymentMethod | ''>('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function pay() {
    if (!method) return;
    setBusy(true); setError('');
    try {
      const result = await closeFoodSession(fetch, company, branchId, tableId, sessionId, method);
      onDone(result);
    } catch {
      setError('Não foi possível confirmar se o pagamento foi registrado. Confira Pedidos ou Financeiro antes de lançar outro recebimento. Uma nova tentativa usa a mesma sessão e não cria um segundo lançamento.');
    } finally { setBusy(false); }
  }
  return <div className="fd-flow" role="dialog" aria-label="Finalizar pagamento">
    <button type="button" className="fd-flow-back" onClick={onBack}><ArrowLeft size={17}/> Voltar à comanda</button>
    <div className="fd-pay-total"><small>Total a pagar</small><strong>{money(totalCents)}</strong><p className="fd-demo-note">{tableName}</p></div>
    <div className="fd-method-grid" role="radiogroup" aria-label="Forma de pagamento">{methods.map(item => <button key={item.key} type="button" role="radio" aria-checked={method === item.key} className={method === item.key ? 'is-selected' : ''} onClick={() => setMethod(item.key)}>{item.icon}<span>{item.label}</span></button>)}</div>
    {!confirming
      ? <button type="button" className="fd-pay-btn" disabled={!method || busy} onClick={() => setConfirming(true)}><CreditCard size={22}/> Registrar recebimento · {money(totalCents)}</button>
      : <div className="fd-confirm" role="alertdialog" aria-label="Confirmar pagamento"><p><strong>Pagar e liberar {tableName}?</strong></p><p>Será lançado manualmente {money(totalCents)} e o atendimento será encerrado. Confirme que o valor foi recebido fora do Planora antes de continuar. Esta ação não pode ser desfeita.</p><div className="fd-flow-actions"><button type="button" className="fd-secondary" disabled={busy} onClick={() => setConfirming(false)}>Voltar</button><button type="button" className="fd-pay-btn" disabled={busy} onClick={() => void pay()}>{busy ? 'Registrando…' : 'Registrar pagamento manual'}</button></div></div>}
    {error && <p className="fd-inline-error" role="alert">{error}</p>}
    <p className="fd-demo-note">O pagamento é lançado manualmente pelo operador autorizado. Nenhuma cobrança externa é disparada; o comprovante fiscal não é emitido.</p>
  </div>;
}

export function TransferPanel({ company, branchId, tableId, tableName, tables, onBack, onDone }: {
  company: FoodCompany; branchId: string; tableId: string; tableName: string;
  tables: FoodTable[]; onBack: () => void; onDone: (targetName: string) => void;
}) {
  const free = tables.filter(table => table.status === 'free' && table.id !== tableId);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function transfer() {
    if (!target) return;
    setBusy(true); setError('');
    try {
      await transferFoodSession(fetch, company, branchId, tableId, target);
      const name = tables.find(table => table.id === target)?.name ?? 'mesa selecionada';
      onDone(name);
    } catch (reason) {
      const code = reason && typeof reason === 'object' && 'code' in reason ? String(reason.code) : '';
      setError(code === 'TARGET_UNAVAILABLE' ? 'Esta mesa não está mais livre. Escolha outra.' : 'Não foi possível transferir o atendimento. Tente novamente.');
    } finally { setBusy(false); }
  }
  return <div className="fd-flow" role="dialog" aria-label="Transferir atendimento">
    <button type="button" className="fd-flow-back" onClick={onBack}><ArrowLeft size={17}/> Voltar à comanda</button>
    <h2 className="fd-flow-title">Transferir atendimento</h2>
    <p className="fd-flow-desc">Escolha a mesa que receberá a comanda de <strong>{tableName}</strong>. Nenhum item ou valor é perdido.</p>
    {free.length === 0 && <p className="fd-inline-empty">Não há mesas livres nesta unidade.</p>}
    <div className="fd-transfer-list" role="radiogroup" aria-label="Mesas livres">{free.map(table => <button key={table.id} type="button" role="radio" aria-checked={target === table.id} className={target === table.id ? 'is-selected' : ''} onClick={() => setTarget(table.id)}><ForkKnife size={19}/><span><strong>{table.name}</strong><small>{table.area}{table.capacity ? ` · até ${table.capacity} pessoas` : ''}</small></span></button>)}</div>
    {error && <p className="fd-inline-error" role="alert">{error}</p>}
    <button type="button" className="fd-pay-btn" disabled={!target || busy} onClick={() => void transfer()}><ForkKnife size={20}/> {busy ? 'Transferindo…' : 'Transferir mesa'}</button>
    <p className="fd-demo-note">A mesa será liberada assim que a transferência for confirmada, com o registro no histórico do atendimento.</p>
  </div>;
}

export function SplitPanel({ company, branchId, tableId, sessionId, totalCents, tableName, canSettle, onBack, onDone }: {
  company: FoodCompany; branchId: string; tableId: string; sessionId: string;
  totalCents: number; tableName: string; canSettle: boolean;
  onBack: () => void; onDone: (result: FoodCloseResult) => void;
}) {
  const [people, setPeople] = useState(2);
  const [selectedMethods, setSelectedMethods] = useState<Array<FoodPaymentMethod | ''>>(() => Array(30).fill(''));
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const shares = splitCents(totalCents, people);
  const canRecord = canSettle && people >= 2 && shares.every((amount, index) => amount > 0 && selectedMethods[index] !== '');
  function choose(index: number, value: FoodPaymentMethod | '') {
    setSelectedMethods(previous => previous.map((method, i) => i === index ? value : method));
    setConfirming(false);
    setError('');
  }
  async function settle() {
    if (!canRecord || busy) return;
    const parts = shares.map((amountCents, index) => ({ amountCents, method: selectedMethods[index] as FoodPaymentMethod }));
    setBusy(true); setError('');
    try {
      const result = await closeFoodSessionSplit(fetch, company, branchId, tableId, sessionId, parts);
      onDone(result);
    } catch (reason) {
      const code = reason && typeof reason === 'object' && 'code' in reason ? String(reason.code) : '';
      setError(code === 'AMOUNT_CHANGED'
        ? 'O total da conta mudou. Volte para a comanda, atualize os valores e refaça a divisão.'
        : code === 'SPLIT_CONFLICT'
          ? 'Esta conta já foi encerrada com outra divisão. Confira o Financeiro antes de tentar novamente.'
          : code === 'FORBIDDEN'
            ? 'Seu perfil não pode registrar pagamentos. Solicite ao caixa ou gerente.'
            : 'Não foi possível confirmar o fechamento. Confira Pedidos e Financeiro antes de registrar qualquer valor novamente. Repetir a mesma divisão não cria outro pagamento.');
    } finally { setBusy(false); }
  }
  return <div className="fd-flow" role="dialog" aria-label="Dividir conta">
    <button type="button" className="fd-flow-back" disabled={busy} onClick={onBack}><ArrowLeft size={17}/> Voltar à comanda</button>
    <h2 className="fd-flow-title">Dividir igualmente</h2>
    <p className="fd-flow-desc">{tableName} · Total {money(totalCents)}</p>
    <div className="fd-split-stepper">
      <button type="button" disabled={busy} aria-label="Uma pessoa a menos" onClick={() => { setPeople(value => Math.max(1, value - 1)); setConfirming(false); }}><Minus size={18}/></button>
      <strong>{people}</strong><span>{people === 1 ? 'pessoa' : 'pessoas'}</span>
      <button type="button" disabled={busy} aria-label="Uma pessoa a mais" onClick={() => { setPeople(value => Math.min(30, value + 1)); setConfirming(false); }}><Plus size={18}/></button>
    </div>
    <div className="fd-pay-total"><small>Total exato, sem centavos perdidos</small><strong>{money(totalCents)}</strong>
      <p className="fd-demo-note">{shares.every(amount => amount === shares[0])
        ? `${people} × ${money(shares[0])}`
        : `${shares.filter(amount => amount === shares[0]).length} × ${money(shares[0])} e ${shares.filter(amount => amount !== shares[0]).length} × ${money(shares.at(-1) ?? 0)}`}</p>
    </div>
    {canSettle && people >= 2
      ? <div className="fd-split-payment-list" role="group" aria-label="Recebimento manual por pessoa">
          {shares.map((amount, index) => <label className="fd-split-payment-row" key={index}>
            <span><strong>Pessoa {index + 1}</strong><small>{money(amount)}</small></span>
            <select value={selectedMethods[index]} disabled={busy || amount === 0}
              aria-label={`Forma de pagamento da pessoa ${index + 1}`}
              onChange={event => choose(index, event.target.value as FoodPaymentMethod | '')}>
              <option value="">Selecione</option>
              {methods.map(method => <option value={method.key} key={method.key}>{method.label}</option>)}
            </select>
          </label>)}
        </div>
      : <p className="fd-demo-note">{canSettle
        ? 'Escolha pelo menos 2 pessoas para registrar um pagamento dividido.'
        : 'Esta divisão é apenas uma prévia. O caixa ou gerente autorizado registra os recebimentos.'}</p>}
    {canSettle && people >= 2 && (!confirming
      ? <button type="button" className="fd-pay-btn" disabled={!canRecord || busy} onClick={() => setConfirming(true)}>
          <CreditCard size={20}/> Conferir recebimentos · {money(totalCents)}
        </button>
      : <div className="fd-confirm" role="alertdialog" aria-label="Confirmar pagamento dividido">
          <p><strong>Registrar os {people} recebimentos e liberar {tableName}?</strong></p>
          <p>Confirme que cada pessoa já pagou o valor indicado. O Planora salva todos os meios de pagamento juntos, em uma única operação, sem cobrança externa. Não é possível desfazer o fechamento.</p>
          <div className="fd-flow-actions">
            <button className="fd-secondary" type="button" disabled={busy} onClick={() => setConfirming(false)}>Revisar</button>
            <button className="fd-pay-btn" type="button" disabled={busy || !canRecord} onClick={() => void settle()}>{busy ? 'Registrando…' : 'Registrar pagamento dividido'}</button>
          </div>
        </div>)}
    {error && <p className="fd-inline-error" role="alert">{error}</p>}
    <p className="fd-demo-note">Recebimentos manuais. O registro acontece somente quando todas as partes forem confirmadas juntas. Não há processamento de Pix, cartão ou emissão fiscal.</p>
  </div>;
}

export function DonePanel({ title, message, onClose }: { title: string; message: string; onClose: () => void }) {
  return <div className="fd-flow fd-done" role="status">
    <div className="fd-done-icon" aria-hidden="true"><Receipt size={34}/></div>
    <h2>{title}</h2>
    <p>{message}</p>
    <button type="button" className="fd-pay-btn" onClick={onClose}>Concluir</button>
  </div>;
}
