import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "@/components/ui/collapsible";
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription } from "@/components/ui/alert-dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { useState, type ReactNode } from 'react';
import { ArrowLeft, Bank, CreditCard, Minus, Plus, DeviceMobile, ForkKnife, Receipt } from '@phosphor-icons/react';
import { money } from './FoodDashboardUI';
import {FoodPartialReceiptsPanel} from './FoodPartialReceiptsPanel';
import type { FoodCompany } from './food-company-access.mjs';
import { closeFoodSession, closeFoodSessionSplit, closeFoodSessionByItems, transferFoodSession, type FoodPaymentMethod, type FoodCloseResult, type FoodSessionItem } from './food-session-api.mjs';
import type { FoodTable } from './food-tables-api.mjs';
import { splitCents } from './food-split-cents.mjs';
import {itemSplitCents} from './food-item-split.mjs';
import {itemAllocations,payerCounts,assignPayerQuantity} from './food-item-allocations.mjs';

const methods: { key: FoodPaymentMethod; label: string; icon: ReactNode }[] = [
  { key: 'cash', label: 'Dinheiro', icon: <Bank size={22}/> },
  { key: 'pix', label: 'Pix', icon: <DeviceMobile size={22}/> },
  { key: 'card_debit', label: 'Débito', icon: <CreditCard size={22}/> },
  { key: 'card_credit', label: 'Crédito', icon: <CreditCard size={22}/> },
  { key: 'meal_voucher', label: 'Vale', icon: <Receipt size={22}/> },
];

export function PayPanel({ company, branchId, tableId, sessionId, tableName, totalCents, feeCents, sessionState, onBack, onDone, onBillRequested }: {
  company: FoodCompany; branchId: string; tableId: string; sessionId: string; tableName: string; totalCents: number;
  feeCents:number; sessionState:'open'|'awaiting_bill';onBillRequested:()=>void;
  onBack: () => void; onDone: (result: FoodCloseResult) => void;
}) {
  const [paymentMode,setPaymentMode]=useState<'whole'|'partial'>('whole');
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
    } catch (reason) {
      const code=reason&&typeof reason==='object'&&'code' in reason?String(reason.code):'';
      setError(code==='PARTIAL_PAYMENT_EXISTS'
        ?'Esta conta já tem recebimentos parciais. Continue em Parcelas para pagar apenas o saldo, sem cobrar duas vezes.'
        :'Não foi possível confirmar se o pagamento foi registrado. Confira Pedidos ou Financeiro antes de lançar outro recebimento. Uma nova tentativa usa a mesma sessão e não cria um segundo lançamento.');
    } finally { setBusy(false); }
  }
  return <section className="fd-flow" aria-label="Finalizar pagamento">
    <Button type="button" className="fd-flow-back" onClick={onBack} variant="ghost"><ArrowLeft size={17}/> Voltar à comanda</Button>
    <div className="fd-pay-total"><small>Total a pagar</small><strong>{money(totalCents)}</strong><p className="fd-demo-note">{tableName}</p></div>
    <Tabs value={paymentMode} onValueChange={value=>{
      if (!busy && (value==='whole' || value==='partial')) {
        setPaymentMode(value);
        setError('');
      }
    }} className="fd-payment-tabs">
      <TabsList className="fd-segmented" aria-label="Modalidade de recebimento">
        <TabsTrigger value="whole" disabled={busy}
          className={paymentMode==='whole'?'is-active':''}>Pagamento integral</TabsTrigger>
        <TabsTrigger value="partial" disabled={busy}
          className={paymentMode==='partial'?'is-active':''}>Receber em parcelas</TabsTrigger>
      </TabsList>
      <TabsContent value="partial" className="fd-payment-panel">
        <FoodPartialReceiptsPanel company={company} branchId={branchId}
          tableId={tableId} sessionId={sessionId} totalCents={totalCents} feeCents={feeCents}
          sessionState={sessionState} onBillRequested={onBillRequested} onSettled={onDone}/>
      </TabsContent>
      <TabsContent value="whole" className="fd-payment-panel">

    <RadioGroup className="fd-method-grid" aria-label="Forma de pagamento" value={method}
      disabled={busy} onValueChange={value => {
        if (methods.some(option => option.key === value)) setMethod(value as FoodPaymentMethod);
      }}>
      {methods.map(item => <Label key={item.key} htmlFor={`fd-pay-${item.key}`}
        className={`fd-radio-choice ${method === item.key ? 'is-selected' : ''}`}>
        <RadioGroupItem id={`fd-pay-${item.key}`} value={item.key} className="fd-radio-indicator"/>
        {item.icon}<span>{item.label}</span>
      </Label>)}
    </RadioGroup>
    {!confirming
      ? <Button type="button" className="fd-pay-btn" disabled={!method || busy} onClick={() => setConfirming(true)} variant="default"><CreditCard size={22}/> Registrar recebimento · {money(totalCents)}</Button>
      : <AlertDialog open={confirming} onOpenChange={open=>{if(!open&&!busy)setConfirming(false);}}>
          <AlertDialogContent container={document.querySelector<HTMLElement>('.fd-app')} className="fd-confirm"
            onEscapeKeyDown={event=>{if(busy)event.preventDefault();}} aria-label="Confirmar pagamento">
            <AlertDialogTitle>Pagar e liberar {tableName}?</AlertDialogTitle>
            <AlertDialogDescription>Será lançado manualmente {money(totalCents)} e o atendimento será encerrado. Confirme que o valor foi recebido fora do Planora antes de continuar. Esta ação não pode ser desfeita.</AlertDialogDescription><div className="fd-flow-actions"><Button type="button" className="fd-secondary" disabled={busy} onClick={() => setConfirming(false)} variant="ghost">Voltar</Button><Button type="button" className="fd-pay-btn" disabled={busy} onClick={() => void pay()} variant="default">{busy ? 'Registrando…' : 'Registrar pagamento manual'}</Button></div></AlertDialogContent></AlertDialog>}
    {error && <p className="fd-inline-error" role="alert">{error}</p>}
    <p className="fd-demo-note">O pagamento é lançado manualmente pelo operador autorizado. Nenhuma cobrança externa é disparada; o comprovante fiscal não é emitido.</p>
      </TabsContent>
    </Tabs>
  </section>;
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
  return <section className="fd-flow" aria-label="Transferir atendimento">
    <Button type="button" className="fd-flow-back" onClick={onBack} variant="ghost"><ArrowLeft size={17}/> Voltar à comanda</Button>
    <h2 className="fd-flow-title">Transferir atendimento</h2>
    <p className="fd-flow-desc">Escolha a mesa que receberá a comanda de <strong>{tableName}</strong>. Nenhum item ou valor é perdido.</p>
    {free.length === 0 && <p className="fd-inline-empty">Não há mesas livres nesta unidade.</p>}
    <RadioGroup className="fd-transfer-list" aria-label="Mesas livres" value={target} disabled={busy}
      onValueChange={value => { if (free.some(table => table.id === value)) setTarget(value); }}>
      {free.map(table => <Label key={table.id} htmlFor={`fd-transfer-${table.id}`}
        className={`fd-radio-choice ${target === table.id ? 'is-selected' : ''}`}>
        <RadioGroupItem id={`fd-transfer-${table.id}`} value={table.id} className="fd-radio-indicator"/>
        <ForkKnife size={19}/><span><strong>{table.name}</strong><small>{table.area}{table.capacity ? ` · até ${table.capacity} pessoas` : ''}</small></span>
      </Label>)}
    </RadioGroup>
    {error && <p className="fd-inline-error" role="alert">{error}</p>}
    <Button type="button" className="fd-pay-btn" disabled={!target || busy} onClick={() => void transfer()} variant="default"><ForkKnife size={20}/> {busy ? 'Transferindo…' : 'Transferir mesa'}</Button>
    <p className="fd-demo-note">A mesa será liberada assim que a transferência for confirmada, com o registro no histórico do atendimento.</p>
  </section>;
}

export function SplitPanel({ company, branchId, tableId, sessionId, totalCents, itemCents, feeCents, items, sessionState, tableName, canSettle, onBack, onDone }: {
  company: FoodCompany; branchId: string; tableId: string; sessionId: string;
  totalCents: number; itemCents: number; feeCents: number; items: FoodSessionItem[];
  sessionState: 'open' | 'awaiting_bill'; tableName: string; canSettle: boolean;
  onBack: () => void; onDone: (result: FoodCloseResult) => void;
}) {
  const [mode, setMode] = useState<'equal' | 'items'>('equal');
  const [people, setPeople] = useState(2);
  const [assigned, setAssigned] = useState<Record<string, Record<number, number>>>({});
  const [selectedMethods, setSelectedMethods] = useState<Array<FoodPaymentMethod | ''>>(() => Array(30).fill(''));
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = items.filter(item => item.state !== 'cancelled');
  const allocations = itemAllocations(active,assigned,people);
  const byItems = allocations ? itemSplitCents(active,allocations,people,itemCents,feeCents) : null;
  const shares = mode === 'equal' ? splitCents(totalCents, people) : byItems ?? [];
  const validShares = shares.length === people && shares.every(amount => amount > 0)
    && shares.reduce((sum, amount) => sum + amount, 0) === totalCents;
  const canRecord = canSettle && people >= 2 && validShares && (mode !== 'items' || allocations !== null)
    && (mode !== 'items' || sessionState === 'awaiting_bill')
    && shares.every((_, index) => selectedMethods[index] !== '');
  function choose(index: number, value: FoodPaymentMethod | '') {
    setSelectedMethods(previous => previous.map((method, i) => i === index ? value : method));
    setConfirming(false); setError('');
  }
  async function settle() {
    if (!canRecord || busy) return;
    const parts = shares.map((amountCents, index) => ({
      amountCents, method: selectedMethods[index] as FoodPaymentMethod,
    }));
    setBusy(true); setError('');
    try {
      const result = mode === 'equal'
        ? await closeFoodSessionSplit(fetch, company, branchId, tableId, sessionId, parts)
        : await closeFoodSessionByItems(fetch, company, branchId, tableId, sessionId, parts, allocations ?? []);
      onDone(result);
    } catch (reason) {
      const code = reason && typeof reason === 'object' && 'code' in reason ? String(reason.code) : '';
      setError(code === 'BILL_REQUIRED'
        ? 'Solicite a conta antes de dividir por itens, para congelar produtos e taxas.'
        : code === 'AMOUNT_CHANGED'
        ? 'Os valores mudaram. Atualize a comanda e redistribua os itens antes de cobrar.'
        : code === 'SPLIT_CONFLICT'
        ? 'Este atendimento já foi encerrado com uma divisão diferente. Confira o Financeiro.'
        : code === 'FORBIDDEN'
        ? 'Apenas o caixa ou gerente autorizado pode registrar os recebimentos.'
        : 'Recebimento incerto. Confira Pedidos e Financeiro antes de tentar novamente com os mesmos dados.');
    } finally { setBusy(false); }
  }
  return <section className="fd-flow" aria-label="Dividir conta">
    <Button type="button" className="fd-flow-back" disabled={busy} onClick={onBack} variant="ghost">
      <ArrowLeft size={17}/> Voltar à comanda
    </Button>
    <h2 className="fd-flow-title">Dividir conta</h2>
    <p className="fd-flow-desc">{tableName} · Total {money(totalCents)}</p>
    <div className="fd-segmented" role="group" aria-label="Tipo de divisão">
      <Button type="button" aria-pressed={mode === 'equal'} className={mode === 'equal' ? 'is-active' : ''}
        disabled={busy} onClick={() => { setMode('equal'); setConfirming(false); setError(''); }} variant="ghost">Igualmente</Button>
      <Button type="button" aria-pressed={mode === 'items'} className={mode === 'items' ? 'is-active' : ''}
        disabled={busy} onClick={() => { setMode('items'); setConfirming(false); setError(''); }} variant="ghost">Por itens</Button>
    </div>
    <div className="fd-split-stepper">
      <Button type="button" disabled={busy} aria-label="Uma pessoa a menos"
        onClick={() => { setPeople(value => Math.max(2, value - 1)); setConfirming(false); }} variant="ghost"><Minus size={18}/></Button>
      <strong>{people}</strong><span>{people === 1 ? 'pessoa' : 'pessoas'}</span>
      <Button type="button" disabled={busy || (mode === 'items' && people >= active.reduce((sum,item)=>sum+item.quantity,0))}
        aria-label="Uma pessoa a mais"
        onClick={() => { setPeople(value => Math.min(30, value + 1)); setConfirming(false); }} variant="ghost"><Plus size={18}/></Button>
    </div>
    {mode === 'items' && <>
      <p className="fd-demo-note">Atribua uma linha inteira ou distribua cada unidade do mesmo produto entre pessoas diferentes. A taxa de serviço é rateada proporcionalmente, e o servidor confere a soma exata de todas as quantidades e valores.</p>
      {sessionState !== 'awaiting_bill' && <p className="fd-inline-error" role="status">Solicite a conta antes de fechar por itens.</p>}
      <div className="fd-item-assignment" role="group" aria-label="Distribuir itens da comanda">
        {active.map(item => {
          const counts=payerCounts(assigned,item.id,item.quantity,people);
          const wholePayer=counts.findIndex(count=>count===item.quantity)+1;
          return <div key={item.id} className="fd-item-assignment-row fd-item-quantity-row">
            <span><strong>{item.quantity}× {item.name}</strong>
              <small>{money(item.unitPriceCents*item.quantity)}</small>
            </span>
            <Label className="fd-item-whole-choice">Tudo para
              <NativeSelect disabled={busy} value={wholePayer||''}
                aria-label={'Atribuir todas as unidades de '+item.name}
                onChange={event=>{
                  const payer=Number(event.target.value);
                  if(payer>=1){
                    setAssigned(prev=>assignPayerQuantity(prev,item.id,item.quantity,people,payer,item.quantity));
                    setConfirming(false);setError('');
                  }
                }}>
                {!wholePayer&&<option value="" disabled>Dividido</option>}
                {Array.from({length:people},(_,index)=>
                  <option key={index} value={index+1}>Pessoa {index+1}</option>)}
              </NativeSelect>
            </Label>
            {item.quantity>1&&<Collapsible className="fd-item-quantity-details">
              <CollapsibleTrigger asChild>
                <Button type="button" className="fd-item-quantity-trigger" variant="ghost">
                  Distribuir {item.quantity} unidades individualmente
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent>
              <div className="fd-item-quantity-grid">
                {Array.from({length:people},(_,index)=><Label key={index}>
                  Pessoa {index+1}
                  <Input type="number" min="0" max={item.quantity} step="1" disabled={busy}
                    aria-label={'Unidades de '+item.name+' para pessoa '+(index+1)}
                    value={counts[index]}
                    onChange={event=>{
                      setAssigned(prev=>assignPayerQuantity(prev,item.id,item.quantity,people,index+1,
                        Math.min(item.quantity,Math.max(0,Number(event.target.value)||0))));
                      setConfirming(false);setError('');
                    }}/>
                </Label>)}
              </div>
              <p className="fd-demo-note">Total distribuído: {counts.reduce((sum,count)=>sum+count,0)} de {item.quantity} unidades.</p>
              </CollapsibleContent>
            </Collapsible>}
          </div>;
        })}
      </div>
      {!byItems && <p className="fd-inline-error" role="status">Distribua os itens entre todas as pessoas, sem deixar ninguém com R$ 0. O limite é de 200 atribuições por fechamento.</p>}
    </>}
    <div className="fd-pay-total">
      <small>{mode === 'items' ? 'Distribuição dos itens e taxas' : 'Divisão exata, sem centavos perdidos'}</small>
      <strong>{money(totalCents)}</strong>
      {mode === 'equal' && <p className="fd-demo-note">{shares.every(amount => amount === shares[0])
        ? people + ' × ' + money(shares[0])
        : shares.filter(amount => amount === shares[0]).length + ' × ' + money(shares[0]) + ' e ' +
          shares.filter(amount => amount !== shares[0]).length + ' × ' + money(shares.at(-1) ?? 0)}</p>}
    </div>
    {canSettle && people >= 2
      ? <div className="fd-split-payment-list" role="group" aria-label="Recebimento manual por pessoa">
          {Array.from({ length: people }, (_, index) => <Label className="fd-split-payment-row" key={index}>
            <span><strong>Pessoa {index + 1}</strong><small>{shares.length ? money(shares[index]) : 'Sem itens'}</small></span>
            <NativeSelect value={selectedMethods[index]} disabled={busy || !validShares}
              aria-label={'Forma de pagamento da pessoa ' + (index + 1)}
              onChange={event => choose(index, event.target.value as FoodPaymentMethod | '')}>
              <option value="">Selecione</option>
              {methods.map(method => <option value={method.key} key={method.key}>{method.label}</option>)}
            </NativeSelect>
          </Label>)}
        </div>
      : <p className="fd-demo-note">{canSettle
        ? 'Escolha pelo menos 2 pessoas para registrar uma divisão.'
        : 'Esta divisão é apenas uma prévia. O caixa autorizado registra os recebimentos.'}</p>}
    {canSettle && people >= 2 && (!confirming
      ? <Button type="button" className="fd-pay-btn" disabled={!canRecord || busy}
          onClick={() => setConfirming(true)} variant="default">
          <CreditCard size={20}/> Conferir recebimentos · {money(totalCents)}
        </Button>
      : <AlertDialog open={confirming} onOpenChange={open=>{if(!open&&!busy)setConfirming(false);}}>
          <AlertDialogContent container={document.querySelector<HTMLElement>('.fd-app')} className="fd-confirm"
            onEscapeKeyDown={event=>{if(busy)event.preventDefault();}} aria-label="Confirmar pagamento dividido">
          <AlertDialogTitle>Registrar os {people} recebimentos e liberar {tableName}?</AlertDialogTitle>
          <AlertDialogDescription>Todos os valores serão registrados juntos. Confirme que cada pessoa pagou fora do Planora. Não há cobrança externa nem emissão fiscal.</AlertDialogDescription>
          <div className="fd-flow-actions">
            <Button className="fd-secondary" type="button" disabled={busy} onClick={() => setConfirming(false)} variant="ghost">Revisar</Button>
            <Button className="fd-pay-btn" type="button" disabled={busy || !canRecord}
              onClick={() => void settle()} variant="default">{busy ? 'Registrando…' : 'Registrar e liberar mesa'}</Button>
          </div>
          </AlertDialogContent>
        </AlertDialog>)}
    {error && <p className="fd-inline-error" role="alert">{error}</p>}
    <p className="fd-demo-note">Operação manual, atômica e auditada. A divisão por itens exige conta solicitada; os meios de pagamento são confirmados pelo caixa.</p>
  </section>;
}

export function DonePanel({ title, message, onClose }: { title: string; message: string; onClose: () => void }) {
  return <div className="fd-flow fd-done" role="status">
    <div className="fd-done-icon" aria-hidden="true"><Receipt size={34}/></div>
    <h2>{title}</h2>
    <p>{message}</p>
    <Button type="button" className="fd-pay-btn" onClick={onClose} variant="default">Concluir</Button>
  </div>;
}
