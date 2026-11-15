import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowsDownUp, Plus, X } from '@phosphor-icons/react';
import { FoodHeading } from './FoodDashboardUI';
import { currentFoodData, foodContextKey, foodRequestPayload } from './food-context.mjs';
import { FoodStockError, adjustFoodStock, createFoodStockItem, getFoodStock, parseStockQuantity, validateStockInput, type FoodStockItem, type FoodStockUnit } from './food-stock-api.mjs';
import { useBranches, BranchPicker, type CompanyPageProps } from './FoodPeopleShared';
import {FoodRecipesPanel} from './FoodRecipesPanel';
import {prepareFoodPendingStockCreate,clearFoodPendingStockCreate,prepareFoodPendingStockAdjust,clearFoodPendingStockAdjust} from './food-pending-add.mjs';

type StockResult = { context: string; items: FoodStockItem[]; canManage: boolean };
const stockUnits: FoodStockUnit[] = ['un', 'kg', 'g', 'l', 'ml'];
const unitLabel: Record<FoodStockUnit, string> = { un: 'unidades', kg: 'kg', g: 'g', l: 'litros', ml: 'ml' };
const adjustReasons = [['compra', 'Compra'], ['consumo', 'Consumo'], ['perda', 'Perda']] as const;
type AdjustReason = (typeof adjustReasons)[number][0];
const formatQuantity = (value: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(value);

export function EstoquePage({ company }: CompanyPageProps) {
  const { branches, branchId, setBranchId, error: branchError } = useBranches(company);
  const [data, setData] = useState<StockResult | null>(null);
  const [loading, setLoading] = useState(true); const [revision, setRevision] = useState(0);
  const [formOpen, setFormOpen] = useState(false); const [saving, setSaving] = useState(false);
  const [name, setName] = useState(''); const [unit, setUnit] = useState<FoodStockUnit>('un'); const [initial, setInitial] = useState(''); const [min, setMin] = useState('');
  const [adjusting, setAdjusting] = useState<FoodStockItem | null>(null); const [delta, setDelta] = useState(''); const [reason, setReason] = useState<AdjustReason>('compra'); const [adjustNote, setAdjustNote] = useState('');
  const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const request = useRef<{ payload: string; key: string } | null>(null);
  const adjustmentRequest = useRef<{ payload: string; key: string } | null>(null);
  const context = foodContextKey(company, branchId); const activeContext = useRef(context); activeContext.current = context;
  const currentData = currentFoodData(data, context, loading);

  useEffect(() => {
    if (!branchId) return;
    const controller = new AbortController(); setLoading(true);
    getFoodStock(fetch, company, branchId, controller.signal)
      .then(result => { if (controller.signal.aborted) return; setData({ context, items: result.items, canManage: result.canManage }); setLoading(false); })
      .catch(() => { if (!controller.signal.aborted) { setData(null); setLoading(false); setError('Não foi possível carregar o estoque.'); } });
    return () => controller.abort();
  }, [company, branchId, context, revision]);

  function resetForm() { setFormOpen(false); setName(''); setUnit('un'); setInitial(''); setMin(''); setError(''); }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const input = validateStockInput({ name, unit, quantity: initial || '0', minQuantity: min || '0' });
    if (!input) { setError('Informe o nome e quantidades válidas, com até três casas decimais.'); return; }
    const payload = foodRequestPayload(context, input);
    const scope=foodRequestPayload(context,{operation:'create-stock-item'});
    let intent:{key:string;replayed:boolean};
    try{intent=prepareFoodPendingStockCreate(window.localStorage,scope,payload,()=>crypto.randomUUID());}
    catch{setError('Existe um cadastro incerto ou o armazenamento está indisponível. Repita exatamente a tentativa anterior para recuperar o resultado, sem duplicar.');return;}
    request.current={payload,key:intent.key};
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await createFoodStockItem(fetch, company, branchId, input, intent.key);
      clearFoodPendingStockCreate(window.localStorage,scope,intent.key);
      if (activeContext.current !== context) return;
      setData(previous => previous?.context === context ? { ...previous, items: previous.items.some(item => item.id === result.item.id) ? previous.items : [...previous.items, result.item] } : previous);
      request.current = null; resetForm(); setNotice(result.replayed ? 'O cadastro anterior foi confirmado.' : 'Item cadastrado.');
    } catch (reason) {
      if (activeContext.current !== context) return;
      if (reason instanceof FoodStockError && [400,403,404,409,422].includes(reason.status))clearFoodPendingStockCreate(window.localStorage,scope,intent.key);
      if (reason instanceof FoodStockError && reason.status === 401) { setData(null); setError('Sua sessão expirou. Entre novamente.'); }
      else if (reason instanceof FoodStockError && reason.status === 409) setError('Já existe um item com esse nome nesta unidade.');
      else setError(reason instanceof FoodStockError && reason.status === 403 ? 'Você não gerencia esta unidade.' : 'Não foi possível cadastrar o item. Tente novamente.');
    } finally { setSaving(false); }
  }

  async function adjust(event: FormEvent) {
    event.preventDefault();
    if (!adjusting) return;
    const magnitude = parseStockQuantity(delta);
    if (!magnitude) { setError('Informe uma quantidade maior que zero.'); return; }
    const signed = reason === 'compra' ? magnitude : -magnitude;
    const payload = foodRequestPayload(context, { id: adjusting.id, delta: signed, reason, note: adjustNote.trim() });
    const scope=foodRequestPayload(context,{operation:'adjust-stock',itemId:adjusting.id});
    let intent:{key:string;replayed:boolean};
    try{intent=prepareFoodPendingStockAdjust(window.localStorage,scope,payload,()=>crypto.randomUUID());}
    catch{setError('Há um ajuste incerto deste item. Repita o mesmo valor e motivo para recuperar o registro sem duplicá-lo.');return;}
    adjustmentRequest.current={payload,key:intent.key};
    setSaving(true); setError(''); setNotice('');
    try {
      const item = await adjustFoodStock(fetch, company, branchId, adjusting.id, signed, reason, adjustNote, intent.key);
      clearFoodPendingStockAdjust(window.localStorage,scope,intent.key);
      if (activeContext.current !== context) return;
      setData(previous => previous?.context === context ? { ...previous, items: previous.items.map(entry => entry.id === item.id ? item : entry) } : previous);
      adjustmentRequest.current = null; setAdjusting(null); setDelta(''); setAdjustNote(''); setNotice(`Estoque de ${item.name} atualizado.`);
    } catch (reasonError) {
      if (reasonError instanceof FoodStockError && [400,403,404,409,422].includes(reasonError.status))clearFoodPendingStockAdjust(window.localStorage,scope,intent.key);
      if (activeContext.current !== context) return;
      setError(reasonError instanceof FoodStockError && reasonError.code === 'INSUFFICIENT_STOCK' ? 'A saída é maior que o saldo disponível.' : 'Não foi possível ajustar o estoque. Tente novamente.');
    } finally { setSaving(false); }
  }

  return <>
    <FoodHeading title="Estoque" description={`Saldos declarados por ${company.name}.`}>
      <BranchPicker branches={branches} branchId={branchId} disabled={saving} onChange={id => { setData(null); setBranchId(id); resetForm(); setAdjusting(null); adjustmentRequest.current = null; setNotice(''); }} />
      {currentData?.canManage && <Button className="fd-primary" type="button" onClick={() => { setName(''); setUnit('un'); setInitial(''); setMin(''); setAdjusting(null); adjustmentRequest.current = null; setNotice(''); setFormOpen(value => !value); }} aria-expanded={formOpen} variant="ghost"><Plus size={17}/> Novo item</Button>}
    </FoodHeading>
    {branchError && <div className="fd-real-feedback is-error" role="alert">{branchError}</div>}
    {formOpen && currentData?.canManage && <form className="fd-panel fd-real-form" onSubmit={event => void submit(event)}>
      <h2>Cadastrar item</h2>
      <div>
        <Label>Nome<Input value={name} onChange={event => setName(event.target.value)} required maxLength={100} placeholder="Ex.: Muçarela" disabled={saving}/></Label>
        <Label>Unidade<NativeSelect value={unit} onChange={event => setUnit(event.target.value as FoodStockUnit)} disabled={saving}>{stockUnits.map(item => <option key={item} value={item}>{unitLabel[item]}</option>)}</NativeSelect></Label>
        <Label>Saldo inicial<Input value={initial} onChange={event => setInitial(event.target.value)} inputMode="decimal" placeholder="Ex.: 10" disabled={saving}/></Label>
        <Label>Mínimo <span>(opcional)</span><Input value={min} onChange={event => setMin(event.target.value)} inputMode="decimal" placeholder="Ex.: 2" disabled={saving}/></Label>
      </div>
      <div className="fd-real-form-actions"><Button className="fd-secondary" type="button" disabled={saving} onClick={resetForm} variant="ghost">Cancelar</Button><Button className="fd-primary" type="submit" disabled={saving} variant="ghost">{saving ? 'Salvando…' : 'Salvar item'}</Button></div>
    </form>}
    {loading && <section className="fd-panel fd-real-empty" role="status">Carregando estoque…</section>}
    {error && <div className="fd-real-feedback is-error" role="alert">{error}{!currentData && <Button type="button" className="fd-secondary" onClick={() => { setError(''); setRevision(value => value + 1); }} variant="ghost">Tentar novamente</Button>}</div>}
    {notice && <div className="fd-real-feedback" role="status">{notice}<Button type="button" aria-label="Fechar aviso" onClick={() => setNotice('')} variant="ghost"><X size={16}/></Button></div>}
    {currentData && <>
      <p className="fd-real-summary"><strong>{currentData.items.length} {currentData.items.length === 1 ? 'item' : 'itens'}</strong><span>O saldo muda apenas por cadastro ou ajuste registrado.</span></p>
      {currentData.items.length === 0
        ? <section className="fd-panel fd-real-empty"><span className="fd-metric-icon"><ArrowsDownUp size={22}/></span><h2>Nenhum item no estoque</h2><p>Cadastre o primeiro item com saldo inicial e mínimo de reposição.</p></section>
        : <ul className="fd-inset-list">{currentData.items.map(item => {
          const low = item.minQuantity > 0 && item.quantity <= item.minQuantity;
          return <li className="fd-inset-row" key={item.id}>
            <div className="fd-inset-main"><strong>{item.name}</strong><small>{formatQuantity(item.quantity)} {unitLabel[item.unit]}{item.minQuantity > 0 ? ` · mínimo ${formatQuantity(item.minQuantity)}` : ''}</small></div>
            <div className="fd-inset-side">{low && <Badge className="fd-item-badge is-draft" variant="outline">Repor</Badge>}{currentData.canManage && <Button type="button" className="fd-secondary fd-mini" onClick={() => { setAdjusting(item); adjustmentRequest.current = null; setDelta(''); setReason('compra'); setAdjustNote(''); setError(''); setNotice(''); }} variant="ghost">Ajustar</Button>}</div>
          </li>;
        })}</ul>}
      <FoodRecipesPanel key={context} company={company} branchId={branchId} stockItems={currentData.items} canManage={currentData.canManage}/>
      {adjusting && currentData.canManage && <form className="fd-panel fd-real-form" onSubmit={event => void adjust(event)}>
        <h2>Ajustar {adjusting.name}</h2>
        <div>
          <Label>Quantidade<Input value={delta} onChange={event => setDelta(event.target.value)} inputMode="decimal" required placeholder="Ex.: 5" disabled={saving}/></Label>
          <Label>Motivo<NativeSelect value={reason} onChange={event => setReason(event.target.value as typeof reason)} disabled={saving}>{adjustReasons.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</NativeSelect></Label>
          <Label>Observação <span>(opcional)</span><Input value={adjustNote} onChange={event => setAdjustNote(event.target.value)} maxLength={120} placeholder="Ex.: nota 1234" disabled={saving}/></Label>
        </div>
        <div className="fd-real-form-actions"><Button className="fd-secondary" type="button" disabled={saving} onClick={() => { setAdjusting(null); adjustmentRequest.current = null; setDelta(''); setAdjustNote(''); setError(''); }} variant="ghost">Cancelar</Button><Button className="fd-primary" type="submit" disabled={saving} variant="ghost">{saving ? 'Registrando…' : 'Registrar ajuste'}</Button></div>
      </form>}
    </>}
  </>;
}
