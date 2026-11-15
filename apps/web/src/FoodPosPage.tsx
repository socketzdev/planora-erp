import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle, Minus, Plus, Printer, ShoppingCart } from '@phosphor-icons/react';
import { FoodHeading, FoodSearch, money } from './FoodDashboardUI';
import type { FoodCompany } from './food-company-access.mjs';
import { getFoodBranches, type FoodBranch } from './food-tables-api.mjs';
import { getFoodProducts, type FoodProduct } from './food-products-api.mjs';
import { createFoodPosSale, getFoodPosSales, FoodPosError, type FoodPosMethod, type FoodPosSale, type FoodPosLine } from './food-pos-api.mjs';
import { foodBranchSelection, foodContextKey, foodRequestPayload } from './food-context.mjs';
import './food-pos.css';
import {prepareFoodPendingPos,clearFoodPendingPos,readFoodPendingPos} from './food-pending-add.mjs';
import {validatePosCart} from './food-pos-api.mjs';

const methods: { value: FoodPosMethod; label: string }[] = [
  {value:'cash',label:'Dinheiro'}, {value:'pix',label:'Pix'},
  {value:'card_credit',label:'Cartão de crédito'}, {value:'card_debit',label:'Cartão de débito'},
  {value:'meal_voucher',label:'Vale-refeição'},
];
const labelMethod = (method: FoodPosMethod) => methods.find(item=>item.value===method)?.label ?? method;

export function FoodPosPage({ company }: { company: FoodCompany }) {
  const [branches,setBranches] = useState<FoodBranch[]>([]);
  const [branchId,setBranchId] = useState('');
  const [products,setProducts] = useState<FoodProduct[]>([]);
  const [canManage,setCanManage] = useState(false);
  const [cart,setCart] = useState<Record<string,number>>({});
  const [search,setSearch] = useState('');
  const [method,setMethod] = useState<FoodPosMethod>('cash');
  const [sales,setSales] = useState<FoodPosSale[]>([]);
  const [lastSale,setLastSale] = useState<FoodPosSale | null>(null);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [revision,setRevision] = useState(0);
  const request = useRef<{payload:string;key:string}|null>(null);
  const activeContext = useRef('');
  const context = foodContextKey(company,branchId);
  activeContext.current = context;

  useEffect(()=>{
    const controller=new AbortController();
    getFoodBranches(fetch,company,controller.signal).then(units=>{
      if (controller.signal.aborted) return;
      setBranches(units);
      setBranchId(current=>foodBranchSelection(current,units).selected);
    }).catch(()=>{if (!controller.signal.aborted) setError('Não foi possível carregar as unidades do restaurante.');});
    return ()=>controller.abort();
  },[company]);

  useEffect(()=>{
    if (!branchId) {setLoading(false);return;}
    const controller=new AbortController();
    setLoading(true);setError('');
    Promise.all([getFoodProducts(fetch,company,branchId,controller.signal),getFoodPosSales(fetch,company,branchId,controller.signal)])
      .then(([catalog,recent])=>{
        if (controller.signal.aborted) return;
        setProducts(catalog.products);setCanManage(recent.canSell);setSales(recent.sales);setLoading(false);
      }).catch(reason=>{
        if (controller.signal.aborted) return;
        setProducts([]);setCanManage(false);setLoading(false);
        if(reason instanceof FoodPosError&&[401,403,404,428].includes(reason.status)){
          setSales([]);setCart({});setLastSale(null);request.current=null;
        }
        setError(reason instanceof FoodPosError && reason.status===401
          ? 'Sua sessão expirou. Entre novamente.' : 'Não foi possível carregar o PDV. Tente novamente.');
      });
    return ()=>controller.abort();
  },[company,branchId,revision]);

  useEffect(()=>{
    if(!branchId)return;
    const scope=foodRequestPayload(context,{operation:'pos-sale'});
    try{
      const pending=readFoodPendingPos(window.localStorage,scope);
      if(!pending)return;
      const tuple:unknown=JSON.parse(pending.payload);
      if(!Array.isArray(tuple)||tuple.length!==2||tuple[0]!==context)throw Error('INVALID_PENDING_POS_SCOPE');
      const saved:unknown=tuple[1];
      if(!saved||typeof saved!=='object'||Array.isArray(saved)||!('items' in saved)||!('method' in saved)
        ||!Array.isArray(saved.items)||typeof saved.method!=='string'
        ||!validatePosCart(saved.items as FoodPosLine[],saved.method as FoodPosMethod))throw Error('INVALID_PENDING_POS');
      const items=validatePosCart(saved.items as FoodPosLine[],saved.method as FoodPosMethod)!;
      setCart(Object.fromEntries(items.map(x=>[x.productId,x.quantity])));
      setMethod(saved.method as FoodPosMethod);
      request.current={payload:pending.payload,key:pending.key};
      setNotice('Encontramos uma venda com confirmação incerta. Confira o carrinho e envie a mesma venda novamente para recuperar o recibo sem duplicar.');
    }catch{setError('Existe uma tentativa anterior inválida ou o armazenamento está indisponível. Não registre outra venda sem conferir o caixa.');}
  },[branchId,context]);

  function changeBranch(id:string) {
    setBranchId(id);setProducts([]);setSales([]);setCart({});
    setLastSale(null);setNotice('');setError('');request.current=null;
  }
  function setQuantity(id:string,delta:number) {
    setCart(previous=>{
      const next={...previous},quantity=Math.min(99,Math.max(0,(next[id]??0)+delta));
      if (!quantity) delete next[id]; else next[id]=quantity;
      return next;
    });
    setLastSale(null);setNotice('');
  }

  const visible=products.filter(product=>`${product.name} ${product.category}`.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')));
  const selected=products.filter(product=>(cart[product.id]??0)>0);
  const lines=selected.map(product=>({productId:product.id,quantity:cart[product.id]}));
  const total=selected.reduce((sum,item)=>sum+item.priceCents*cart[item.id],0);
  const count=lines.reduce((sum,item)=>sum+item.quantity,0);
  async function checkout(event:FormEvent) {
    event.preventDefault();
    if (saving || !canManage || !branchId || !lines.length) return;
    const payload=foodRequestPayload(context,{items:lines,method});
    const scope=foodRequestPayload(context,{operation:'pos-sale'});
    let intent:{key:string;replayed:boolean};
    try{intent=prepareFoodPendingPos(window.localStorage,scope,payload,()=>crypto.randomUUID());}
    catch{setError('Há uma venda anterior sem confirmação. Reconstitua exatamente o carrinho e método anteriores antes de repetir, ou confira o histórico do caixa.');return;}
    request.current={payload,key:intent.key};
    setSaving(true);setError('');setNotice('');
    try {
      const result=await createFoodPosSale(fetch,company,branchId,lines,method,intent.key);
      clearFoodPendingPos(window.localStorage,scope,intent.key);
      if (activeContext.current!==context) return;
      setLastSale(result.sale);setCart({});request.current=null;
      setNotice(result.replayed ? 'Venda já registrada anteriormente. Recibo recuperado.' : 'Venda de balcão registrada com sucesso.');
      setRevision(value=>value+1);
    } catch(reason) {
      if(reason instanceof FoodPosError&&([400,403,404,422].includes(reason.status)
        ||['PRODUCT_NOT_FOUND','INSUFFICIENT_STOCK'].includes(reason.code)))
        clearFoodPendingPos(window.localStorage,scope,intent.key);
      if (activeContext.current!==context) return;
      if (reason instanceof FoodPosError && reason.code==='IDEMPOTENCY_CONFLICT')
        setError('A chave desta tentativa já foi usada em outra venda. Revise o carrinho.');
      else if (reason instanceof FoodPosError && reason.code==='PRODUCT_NOT_FOUND')
        setError('Um produto não está mais disponível. Atualize o cardápio antes de confirmar.');
      else if (reason instanceof FoodPosError && reason.code==='INSUFFICIENT_STOCK')
        setError('Estoque insuficiente em um ingrediente da ficha técnica. Nenhuma venda foi registrada. Confira Estoque e reponha os insumos.');
      else if (reason instanceof FoodPosError && reason.status===403)
        setError('Seu perfil não pode registrar vendas nesta unidade.');
      else setError('Não foi possível confirmar a venda. Tente novamente sem alterar o carrinho para evitar duplicação.');
    } finally {setSaving(false);}
  }
  return <>
    <FoodHeading title="PDV de balcão" description="Venda presencial sem mesa, registrada diretamente no caixa.">
      {branches.length>1 ? <Label className="fd-real-branch">Unidade
        <NativeSelect value={branchId} onChange={event=>changeBranch(event.target.value)} disabled={saving}>
          {branches.map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </NativeSelect></Label> : branches.length===1 ? <Badge className="fd-static-chip" variant="outline">{branches[0].name}</Badge> : null}
    </FoodHeading>
    {error && <div className="fd-real-feedback is-error" role="alert">{error} <Button type="button" className="fd-secondary" onClick={()=>setRevision(value=>value+1)} variant="ghost">Atualizar</Button></div>}
    {notice && <div className="fd-real-feedback" role="status"><CheckCircle size={17}/> {notice}</div>}
    {loading ? <section className="fd-panel fd-real-empty" role="status">Carregando caixa e catálogo…</section>
      : !branchId ? <section className="fd-panel fd-real-empty">Nenhuma unidade disponível.</section>
      : <div className="fd-pos-layout">
        <section className="fd-panel fd-pos-products">
          <div className="fd-panel-heading"><h2>Produtos</h2><span>{products.length} no cardápio</span></div>
          <FoodSearch value={search} onChange={setSearch} placeholder="Buscar produto no PDV…"/>
          {!products.length ? <p className="fd-inline-empty">Cadastre produtos no Cardápio antes de vender.</p>
            : <div className="fd-pos-products-list">{visible.map(product=><div className="fd-pos-product" key={product.id}>
              <div><strong>{product.name}</strong><small>{product.category} · {money(product.priceCents)}</small></div>
              <div className="fd-pos-stepper">
                <Button type="button" aria-label={`Remover uma unidade de ${product.name}`} disabled={!canManage||saving||!cart[product.id]} onClick={()=>setQuantity(product.id,-1)} variant="ghost"><Minus size={15}/></Button>
                <span>{cart[product.id]??0}</span>
                <Button type="button" aria-label={`Adicionar uma unidade de ${product.name}`} disabled={!canManage||saving||Object.keys(cart).length>=50&&!cart[product.id]||(cart[product.id]??0)>=99} onClick={()=>setQuantity(product.id,1)} variant="ghost"><Plus size={15}/></Button>
              </div>
            </div>)}</div>}
        </section>
        <section className="fd-panel fd-pos-checkout">
          <div className="fd-panel-heading"><h2><ShoppingCart size={19}/> Carrinho</h2><span>{count} {count===1?'item':'itens'}</span></div>
          {selected.length ? <ul className="fd-pos-cart">{selected.map(product=><li key={product.id}><span>{cart[product.id]}× {product.name}</span><strong>{money(product.priceCents*cart[product.id])}</strong></li>)}</ul>
            : <p className="fd-inline-empty">Adicione produtos para iniciar uma venda.</p>}
          <form onSubmit={event=>void checkout(event)}>
            <div className="fd-pos-total"><span>Total estimado</span><strong>{money(total)}</strong></div>
            <Label className="fd-pos-method">Forma de pagamento recebida
              <NativeSelect value={method} disabled={!canManage||saving} onChange={event=>{setMethod(event.target.value as FoodPosMethod);setLastSale(null);}}>
                {methods.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
              </NativeSelect>
            </Label>
            <Button type="submit" className="fd-primary fd-pos-submit" disabled={!canManage||!lines.length||saving} variant="default">
              {saving?'Registrando…':`Registrar venda · ${money(total)}`}
            </Button>
            <p className="fd-demo-note">Registro manual: selecione uma forma de pagamento já recebida. Não há cobrança automática, Pix gerado ou emissão fiscal.</p>
          </form>
          {lastSale && <div className="fd-pos-receipt" role="status">
            <strong>Venda registrada no caixa · {money(lastSale.amountCents)}</strong>
            <small>{labelMethod(lastSale.method)} · #{lastSale.id.slice(0,8).toUpperCase()}</small>
            <Button type="button" className="fd-secondary" onClick={()=>window.print()} variant="ghost"><Printer size={16}/> Imprimir página</Button>
          </div>}
        </section>
      </div>}
    {branchId && <section className="fd-panel fd-pos-recent">
      <div className="fd-panel-heading"><h2>Últimas vendas do balcão</h2></div>
      {sales.length ? <ul className="fd-inset-list">{sales.map(sale=><li className="fd-inset-row" key={sale.id}>
        <div className="fd-inset-main"><strong>{sale.items.map(item=>`${item.quantity}× ${item.name}`).join(', ')}</strong>
          <small>{new Date(sale.createdAt).toLocaleString('pt-BR')} · {labelMethod(sale.method)}</small></div>
        <div className="fd-inset-side"><b>{money(sale.amountCents)}</b></div>
      </li>)}</ul> : <p className="fd-inline-empty">Nenhuma venda de balcão registrada nesta unidade.</p>}
    </section>}
  </>;
}
