import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {CheckCircle,Minus,Plus,Motorcycle,Printer} from '@phosphor-icons/react';
import {FoodHeading,FoodSearch,money} from './FoodDashboardUI';
import type {FoodCompany} from './food-company-access.mjs';
import {useBranches,BranchPicker} from './FoodPeopleShared';
import {getFoodProducts,type FoodProduct} from './food-products-api.mjs';
import {foodContextKey,foodRequestPayload} from './food-context.mjs';
import {getFoodDeliveries,createFoodDelivery,advanceFoodDelivery,receiveFoodDelivery,FoodDeliveryError,
  type DeliveryOrder,type DeliveryMethod,type DeliveryState,type DeliveryInput} from './food-delivery-api.mjs';
import {FoodDeliveryLocalPrintPanel} from './FoodDeliveryLocalPrintPanel';
import type {FoodPrintJob} from './food-print-jobs-api.mjs';
import './styles/food/delivery.css';
import {preparePendingFingerprint,clearPendingFingerprint,hasPendingFingerprint} from './food-pending-fingerprint.mjs';

const stateNames:Record<DeliveryState,string>={
  received:'Recebido',preparing:'Em preparo',ready:'Pronto',out_for_delivery:'Saiu para entrega',
  delivered:'Entregue',cancelled:'Cancelado'
};
const nextState:Partial<Record<DeliveryState,DeliveryState>>={
  received:'preparing',preparing:'ready',ready:'out_for_delivery',out_for_delivery:'delivered'
};
const options:{value:DeliveryMethod;label:string}[]=[
  {value:'cash',label:'Dinheiro'},{value:'pix',label:'Pix manual'},
  {value:'card_credit',label:'Crédito'},{value:'card_debit',label:'Débito'},{value:'meal_voucher',label:'Vale'}
];
function deliveryPrintJob(order:DeliveryOrder):FoodPrintJob{
  return {id:order.id,sessionId:order.id,tableId:order.id,createdAt:order.createdAt,createdBy:'delivery',
    payload:{sessionId:order.id,tableId:order.id,tableName:'ENTREGA '+order.id.slice(0,8).toUpperCase(),
      tableArea:'Entrega',openedBy:order.customerName,
      delivery:{customerName:order.customerName,phone:order.phone,address:order.address,notes:order.notes},
      items:order.items.map(item=>({id:item.productId,name:item.name,quantity:item.quantity,notes:''}))}};
}
export function FoodDeliveryPage({company}:{company:FoodCompany}){
  const {branches,branchId,setBranchId,error:branchError}=useBranches(company);
  const [products,setProducts]=useState<FoodProduct[]>([]);
  const [orders,setOrders]=useState<DeliveryOrder[]>([]);
  const [canManage,setCanManage]=useState(false);
  const [cart,setCart]=useState<Record<string,number>>({});
  const [query,setQuery]=useState('');
  const [customerName,setCustomerName]=useState('');
  const [phone,setPhone]=useState('');
  const [address,setAddress]=useState('');
  const [notes,setNotes]=useState('');
  const [method,setMethod]=useState<DeliveryMethod>('cash');
  const [confirmId,setConfirmId]=useState('');
  const [printId,setPrintId]=useState('');
  const [paper,setPaper]=useState<'58'|'80'>('80');
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [revision,setRevision]=useState(0);
  const request=useRef<{payload:string;key:string}|null>(null);
  const context=foodContextKey(company,branchId);
  const active=useRef(context);active.current=context;
  const creating=useRef(false);
  useEffect(()=>{
    if(!branchId){setLoading(false);return;}
    const controller=new AbortController();
    setLoading(true);setError('');
    const refresh=async()=>Promise.all([
      getFoodDeliveries(fetch,company,branchId,controller.signal),
      getFoodProducts(fetch,company,branchId,controller.signal)
    ]).then(([delivery,catalog])=>{
      if(controller.signal.aborted||active.current!==context)return;
      setOrders(delivery.orders);setCanManage(delivery.canManage);
      setProducts(catalog.products);setLoading(false);
    }).catch(()=>{
      if(!controller.signal.aborted&&active.current===context){
        setOrders([]);setProducts([]);setCanManage(false);setLoading(false);
        setError('Falha ao consultar entregas. Confira a conexão e tente novamente.');
      }
    });
    void refresh();
    const timer=window.setInterval(()=>{
      if(!document.hidden&&navigator.onLine)void refresh();
    },20000);
    return()=>{controller.abort();window.clearInterval(timer);};
  },[company,branchId,context,revision]);
  useEffect(()=>{
    if(!branchId)return;
    const scope=foodRequestPayload(context,{operation:'delivery-create'});
    try{
      if(hasPendingFingerprint(window.localStorage,'delivery',scope))
        setNotice('Há uma entrega com confirmação incerta neste navegador. Reinsira exatamente os dados originais para recuperar o pedido sem duplicar.');
    }catch{setError('Não foi possível verificar a tentativa de entrega anterior. Confira os pedidos antes de registrar outro.');}
  },[context,branchId]);
  function changeBranch(id:string){
    setBranchId(id);setProducts([]);setOrders([]);setCart({});
    setCustomerName('');setPhone('');setAddress('');setNotes('');
    setPrintId('');setConfirmId('');setError('');setNotice('');request.current=null;
  }
  function add(id:string,delta:number){
    setCart(previous=>{
      const next={...previous};
      const qty=Math.min(99,Math.max(0,(next[id]??0)+delta));
      if(qty===0)delete next[id];else next[id]=qty;
      return next;
    });
    request.current=null;
  }
  const picked=products.filter(item=>(cart[item.id]??0)>0);
  const items=picked.map(item=>({productId:item.id,quantity:cart[item.id]}));
  const total=picked.reduce((sum,item)=>sum+item.priceCents*cart[item.id],0);
  const visibleProducts=products.filter(item=>(item.name+' '+item.category).toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')));
  async function create(event:FormEvent){
    event.preventDefault();
    if(busy||creating.current||!canManage||!items.length||!branchId)return;
    creating.current=true;
    const input:DeliveryInput={customerName,phone,address,notes,items};
    const payload=foodRequestPayload(context,input);
    const scope=foodRequestPayload(context,{operation:'delivery-create'});
    setBusy('create');setError('');setNotice('');
    try{
      const intent=await preparePendingFingerprint(window.localStorage,'delivery',scope,payload,()=>crypto.randomUUID());
      request.current={payload,key:intent.key};
      const result=await createFoodDelivery(fetch,company,branchId,input,intent.key);
      clearPendingFingerprint(window.localStorage,'delivery',scope,intent.key);
      if(active.current!==context)return;
      setNotice(result.replayed?'Pedido já cadastrado anteriormente.':'Pedido de entrega registrado, aguardando preparo.');
      request.current=null;setCart({});setCustomerName('');setPhone('');setAddress('');setNotes('');
      setRevision(n=>n+1);
    }catch(reason){
      if(reason instanceof FoodDeliveryError&&([400,403,404,422].includes(reason.status)
        ||reason.code==='INSUFFICIENT_STOCK')){
        const key=request.current?.payload===payload?request.current.key:null;
        if(key)clearPendingFingerprint(window.localStorage,'delivery',scope,key);
      }
      if(active.current===context)setError(reason&&typeof reason==='object'&&'code'in reason&&reason.code==='INSUFFICIENT_STOCK'
        ?'Faltam insumos para esta entrega. Nenhum pedido foi registrado. Reponha o estoque ou revise a ficha técnica.'
        :'Há uma entrega com confirmação incerta ou dados divergentes. Reenvie os mesmos dados ou confira os pedidos antes de registrar outra.');
    }finally{creating.current=false;setBusy('');}
  }
  async function advance(order:DeliveryOrder,state:DeliveryState){
    if(busy||!canManage)return;
    setBusy(order.id);setError('');setNotice('');
    try{
      const result=await advanceFoodDelivery(fetch,company,branchId,order.id,state);
      if(active.current!==context)return;
      setNotice(result.replayed?'Esta etapa já estava registrada.':'Pedido atualizado para '+stateNames[state]+'.');
      setRevision(n=>n+1);
    }catch{
      if(active.current===context)setError('Não foi possível atualizar a entrega. Atualize a lista antes de tentar novamente.');
    }finally{setBusy('');}
  }
  async function receive(order:DeliveryOrder){
    if(busy||!canManage||confirmId!==order.id||order.state!=='delivered'||order.paidAt)return;
    setBusy(order.id);setError('');setNotice('');
    try{
      const result=await receiveFoodDelivery(fetch,company,branchId,order.id,method);
      if(active.current!==context)return;
      setNotice(result.replayed?'Recebimento manual já registrado anteriormente.':'Recebimento manual de '+money(result.amountCents)+' registrado no caixa.');
      setConfirmId('');setRevision(n=>n+1);
    }catch{
      if(active.current===context)setError('Falha ao confirmar o recebimento. Confira o Financeiro e a entrega antes de tentar novamente.');
    }finally{setBusy('');}
  }
  return <>
    <FoodHeading title="Entregas" description="Pedidos de delivery, preparo, expedição e recebimentos manuais.">
      <BranchPicker branches={branches} branchId={branchId} disabled={!!busy} onChange={changeBranch}/>
    </FoodHeading>
    {branchError&&<p className="fd-inline-error" role="alert">{branchError}</p>}
    {error&&<p className="fd-inline-error" role="alert">{error} <Button type="button" className="fd-secondary" onClick={()=>setRevision(n=>n+1)} variant="ghost">Atualizar</Button></p>}
    {notice&&<p className="fd-real-feedback" role="status"><CheckCircle size={17}/>{notice}</p>}
    {loading?<section className="fd-panel fd-real-empty" role="status">Carregando entregas e cardápio…</section>:
    !branchId?<section className="fd-panel fd-real-empty">Nenhuma unidade disponível.</section>:
    <div className="fd-delivery-grid">
      <section className="fd-panel fd-delivery-create">
        <div className="fd-panel-heading"><h2>Novo pedido</h2><Motorcycle size={22}/></div>
        <form onSubmit={event=>void create(event)}>
          <div className="fd-delivery-fields">
            <Label>Nome do cliente<Input required maxLength={100} value={customerName} onChange={e=>setCustomerName(e.target.value)} disabled={!!busy}/></Label>
            <Label>Telefone com DDD<Input required type="tel" maxLength={20} value={phone} onChange={e=>setPhone(e.target.value)} disabled={!!busy} placeholder="11999998888"/></Label>
            <Label>Endereço completo<Input required maxLength={240} value={address} onChange={e=>setAddress(e.target.value)} disabled={!!busy} placeholder="Rua, número, bairro, referência"/></Label>
            <Label>Observações<Input maxLength={300} value={notes} onChange={e=>setNotes(e.target.value)} disabled={!!busy}/></Label>
          </div>
          <h3>Itens do pedido</h3>
          <FoodSearch value={query} onChange={setQuery} placeholder="Buscar no cardápio…"/>
          <div className="fd-delivery-catalog">{visibleProducts.map(product=><div key={product.id} className="fd-delivery-product">
            <div><strong>{product.name}</strong><small>{money(product.priceCents)}</small></div>
            <div className="fd-pos-stepper">
              <Button type="button" aria-label={'Retirar '+product.name} disabled={!cart[product.id]||!!busy} onClick={()=>add(product.id,-1)} variant="ghost"><Minus size={15}/></Button>
              <span>{cart[product.id]??0}</span>
              <Button type="button" aria-label={'Adicionar '+product.name} disabled={!!busy||((cart[product.id]??0)===0&&Object.keys(cart).length>=50)||(cart[product.id]??0)>=99} onClick={()=>add(product.id,1)} variant="ghost"><Plus size={15}/></Button>
            </div>
          </div>)}</div>
          <div className="fd-delivery-total"><span>Total dos produtos</span><strong>{money(total)}</strong></div>
          <p className="fd-demo-note">Não há frete calculado, cobrança automática ou emissão fiscal. O pagamento só entra no financeiro depois da confirmação manual de recebimento.</p>
          <Button className="fd-primary" type="submit" disabled={!canManage||!items.length||!!busy} variant="ghost">{busy==='create'?'Salvando…':'Cadastrar entrega'}</Button>
        </form>
      </section>
      <section className="fd-panel fd-delivery-list">
        <div className="fd-panel-heading"><h2>Fila de entregas</h2><small>{orders.length} mais recentes</small></div>
        {!orders.length&&<p className="fd-inline-empty">Nenhum pedido de entrega registrado nesta unidade.</p>}
        <div className="fd-delivery-orders">{orders.map(order=><article className="fd-delivery-order" key={order.id}>
          <div className="fd-delivery-order-head">
            <div><strong>{order.customerName}</strong><small>#{order.id.slice(0,8).toUpperCase()} · {new Date(order.createdAt).toLocaleString('pt-BR')}</small></div>
            <span className={'fd-delivery-state is-'+order.state}>{stateNames[order.state]}</span>
          </div>
          <p className="fd-delivery-address">{order.address} · {order.phone}</p>
          {order.notes&&<p className="fd-demo-note">Obs.: {order.notes}</p>}
          <ul className="fd-delivery-items">{order.items.map(item=><li key={item.productId}>
            <span>{item.quantity}× {item.name}</span><b>{money(item.unitPriceCents*item.quantity)}</b>
          </li>)}</ul>
          <div className="fd-delivery-order-total"><strong>{money(order.totalCents)}</strong>
            <span>{order.paidAt?'Recebido manualmente · '+(options.find(x=>x.value===order.paidMethod)?.label??''):'Recebimento pendente'}</span>
          </div>
          <div className="fd-delivery-actions">
            {nextState[order.state]&&<Button className="fd-primary" type="button" disabled={!!busy} onClick={()=>void advance(order,nextState[order.state]!)} variant="ghost">
              {stateNames[nextState[order.state]!]}
            </Button>}
            {['received','preparing','ready'].includes(order.state)&&<Button className="fd-secondary" type="button" disabled={!!busy} onClick={()=>void advance(order,'cancelled')} variant="ghost">Cancelar</Button>}
            <Button type="button" className="fd-secondary" onClick={()=>setPrintId(current=>current===order.id?'':order.id)} variant="ghost"><Printer size={16}/> Comanda</Button>
            {order.state==='delivered'&&!order.paidAt&&<Button type="button" className="fd-primary" disabled={!!busy} onClick={()=>setConfirmId(order.id)} variant="ghost">Registrar recebimento</Button>}
          </div>
          {printId===order.id&&<div className="fd-delivery-print">
            <Label>Bobina <NativeSelect value={paper} onChange={e=>setPaper(e.target.value as '58'|'80')}><option value="58">58 mm</option><option value="80">80 mm</option></NativeSelect></Label>
            <FoodDeliveryLocalPrintPanel job={deliveryPrintJob(order)} paperSize={paper}/>
          </div>}
          {confirmId===order.id&&order.state==='delivered'&&!order.paidAt&&<div className="fd-delivery-confirm" role="group" aria-label="Confirmar recebimento manual">
            <p>Confirme que os {money(order.totalCents)} foram recebidos fora do Planora. O registro não pode ser desfeito automaticamente.</p>
            <Label>Forma recebida<NativeSelect value={method} disabled={!!busy} onChange={e=>setMethod(e.target.value as DeliveryMethod)}>
              {options.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}
            </NativeSelect></Label>
            <Button className="fd-primary" type="button" disabled={!!busy} onClick={()=>void receive(order)} variant="ghost">{busy===order.id?'Registrando…':'Confirmar recebimento'}</Button>
            <Button className="fd-secondary" type="button" disabled={!!busy} onClick={()=>setConfirmId('')} variant="ghost">Voltar</Button>
          </div>}
        </article>)}</div>
      </section>
    </div>}
  </>;
}
