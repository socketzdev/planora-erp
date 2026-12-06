import { DeliveryZones } from "./delivery-zones"
import { FoodEmptyArtwork } from "./food-artwork"
import { useRef, useState, type FormEvent } from "react"
import { MapPin, Plus, Truck } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { brl, foodClient, type FoodOrder, type FoodSnapshot } from "@/lib/api/food"

type Props={companyId:string;data:FoodSnapshot;disabled:boolean;loading:boolean;onPageChange:(page:number)=>void;onChanged:()=>Promise<void>}
export function FoodOwnerOrders({companyId,data,disabled,loading,onPageChange,onChanged}:Props){
  const [busy,setBusy]=useState(false)
  const [deliveryOpen,setDeliveryOpen]=useState(false)
  const [counterOpen,setCounterOpen]=useState(false)
  const [counterCustomer,setCounterCustomer]=useState("")
  const [counterProduct,setCounterProduct]=useState("")
  const [counterQuantity,setCounterQuantity]=useState(1)
  const [counterCart,setCounterCart]=useState<{productId:string;quantity:number}[]>([])
  const [tableOrderOpen,setTableOrderOpen]=useState(false)
  const [checkId,setCheckId]=useState("")
  const [tableProduct,setTableProduct]=useState("")
  const [tableQuantity,setTableQuantity]=useState(1)
  const [tableCart,setTableCart]=useState<{productId:string;quantity:number}[]>([])
  const [tableNotes,setTableNotes]=useState<Record<string,string>>({})
  const [zonesOpen,setZonesOpen]=useState(false)
  const lock=useRef(false)
  const [error,setError]=useState("")
  const [confirm,setConfirm]=useState<{title:string;description:string;run:()=>Promise<unknown>}|null>(null)
  const [customer,setCustomer]=useState("")
  const [zoneId,setZoneId]=useState("")
  const [address,setAddress]=useState("")
  const [product,setProduct]=useState("")
  const [quantity,setQuantity]=useState(1)
  const [cart,setCart]=useState<{productId:string;quantity:number}[]>([])
  const [assigned,setAssigned]=useState<Record<string,string>>({})
  const available=data.products.filter(item=>Boolean(item.active) && item.stockAvailable!==false && item.stockAvailable!==0)
  const chosen=available.some(item=>item.id===product)?product:available[0]?.id??""
  const zones=data.deliveryZones.filter(zone=>Boolean(zone.active))
  // Never silently choose another table when a selection disappears or changes.
  const selectedCheck=data.checks.find(check=>check.id===checkId)??null
  const tableChosen=available.some(item=>item.id===tableProduct)?tableProduct:available[0]?.id??""
  const tableTotal=tableCart.reduce((total,line)=>total+(available.find(item=>item.id===line.productId)?.priceCents??0)*line.quantity,0)
  const zone=zones.find(item=>item.id===zoneId)
  const needsZone=zones.length>0&&!zone
  const subtotal=cart.reduce((sum,line)=>{
    const item=available.find(value=>value.id===line.productId)
    return sum+(item?.priceCents??0)*line.quantity
  },0)
  const total=subtotal+(zone?.feeCents??0)
  async function run(action:()=>Promise<unknown>){
    if(lock.current)return
    lock.current=true
    setBusy(true);setError("")
    try{await action();await onChanged();setConfirm(null)}
    catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível concluir a operação.")}
    finally{setBusy(false);lock.current=false}
  }
  const ask=(title:string,description:string,action:()=>Promise<unknown>)=>setConfirm({title,description,run:action})
  function addLine(){
    if(!chosen)return
    setCart(previous=>{
      const existing=previous.find(item=>item.productId===chosen)
      if(existing)return previous.map(item=>item.productId===chosen
        ?{...item,quantity:Math.min(99,item.quantity+quantity)}:item)
      return [...previous,{productId:chosen,quantity}]
    })
  }
  function addTableLine(){
    if(!tableChosen)return
    if(tableCart.length>=30&&!tableCart.some(line=>line.productId===tableChosen)){
      setError("Cada pedido aceita até 30 produtos diferentes.")
      return
    }
    setError("")
    setTableCart(lines=>{
      const existing=lines.find(item=>item.productId===tableChosen)
      if(existing)return lines.map(item=>item.productId===tableChosen?{...item,quantity:Math.min(99,item.quantity+tableQuantity)}:item)
      return [...lines,{productId:tableChosen,quantity:tableQuantity}]
    })
  }
  function submitTableOrder(event:FormEvent){
    event.preventDefault()
    if(!selectedCheck||!tableCart.length||tableCart.length>30||
      tableCart.some(line=>!available.some(item=>item.id===line.productId)))return
    const idempotencyKey=crypto.randomUUID()
    const items=tableCart.map(line=>({
      ...line,...(tableNotes[line.productId]?.trim()?{note:tableNotes[line.productId].trim()}:{}),
    }))
    const summary=selectedCheck.guestName+" · "+brl(tableTotal)
    ask("Confirmar pedido da mesa",summary+". Confira a mesa, os tamanhos e observações. O pedido será enviado à fila de impressão.",async()=>{
      await foodClient.order(companyId,{channel:"table",checkId:selectedCheck.id,items,confirmed:true,idempotencyKey})
      setTableCart([]);setTableNotes({});setCheckId("");setTableOrderOpen(false)
    })
  }
  const counterChosen=available.some(item=>item.id===counterProduct)?counterProduct:available[0]?.id??""
  const counterTotal=counterCart.reduce((total,line)=>total+(available.find(item=>item.id===line.productId)?.priceCents??0)*line.quantity,0)
  function addCounterLine(){
    if(!counterChosen)return
    setCounterCart(previous=>{
      const existing=previous.find(item=>item.productId===counterChosen)
      if(existing)return previous.map(item=>item.productId===counterChosen
        ?{...item,quantity:Math.min(99,item.quantity+counterQuantity)}:item)
      return [...previous,{productId:counterChosen,quantity:counterQuantity}]
    })
  }
  function submitCounter(event:FormEvent){
    event.preventDefault()
    if(!counterCart.length||counterCart.some(line=>!available.some(item=>item.id===line.productId)))return
    const idempotencyKey=crypto.randomUUID()
    const name=counterCustomer.trim()
    ask("Confirmar pedido de balcão",(name||"Balcão")+" · "+brl(counterTotal)+". O pedido vai para a cozinha e fica pronto para retirada, sem comanda de mesa.",
      async()=>{
        await foodClient.counterOrder(companyId,counterCart,idempotencyKey,name||undefined)
        setCounterCart([]);setCounterCustomer("");setCounterOpen(false)
      })
  }
  function submitDelivery(event:FormEvent){
    event.preventDefault()
    if(needsZone||!customer.trim()||!address.trim()||!cart.length||cart.some(line=>!available.some(p=>p.id===line.productId)))return
    const idempotencyKey=crypto.randomUUID()
    ask("Confirmar pedido de entrega",customer+" · "+brl(total)+" · "+cart.length+" item(ns). Os itens entrarão nas filas de impressão dos respectivos setores.",async()=>{
      await foodClient.deliveryOrder(companyId,customer,address,cart,idempotencyKey,
        zone?{deliveryZoneId:zone.id,expectedDeliveryFeeCents:zone.feeCents}:undefined)
      setCustomer("");setAddress("");setCart([]);setZoneId("");setDeliveryOpen(false)
    })
  }
  function nextStatus(item:FoodOrder):FoodOrder["status"]|null{
    if(item.status==="confirmed")return "preparing"
    if(item.status==="preparing")return "ready"
    if(item.status==="ready"&&item.channel==="delivery")return "dispatched"
    return null
  }
  const statusText:Record<string,string>={confirmed:"Confirmado",preparing:"Preparando",ready:"Pronto",dispatched:"Em entrega",delivered:"Entregue",cancelled:"Cancelado"}
  const nextLabel:Record<string,string>={preparing:"Iniciar preparo",ready:"Marcar pronto",dispatched:"Despachar"}
  return <div className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-[15px] font-semibold">Pedidos recebidos</h2>
      <div className="flex flex-wrap items-center gap-2">
        <Sheet open={counterOpen} onOpenChange={setCounterOpen}>
          <SheetTrigger asChild><Button type="button" size="sm" variant="outline" className="h-9 rounded-xl" disabled={disabled}>
            <Plus className="size-4"/> Balcão
          </Button></SheetTrigger>
          <SheetContent side="right" data-planora-ios-dialog className="w-full max-w-full gap-4 overflow-y-auto p-6 sm:max-w-lg">
            <SheetHeader className="px-0 pt-4"><SheetTitle>Novo pedido de balcão</SheetTitle>
              <SheetDescription>Pedido sem mesa e sem entrega: o cliente retira no balcão quando estiver pronto. O nome é opcional.</SheetDescription>
            </SheetHeader>
            <form className="space-y-4" onSubmit={submitCounter}>
              <label className="block space-y-2 text-sm font-medium">Cliente (opcional)
                <Input className="mt-1" maxLength={80} value={counterCustomer} placeholder="Balcão" onChange={e=>setCounterCustomer(e.target.value)}/>
              </label>
              <label className="block space-y-2 text-sm font-medium">Produto
                <Select value={counterChosen} onValueChange={setCounterProduct} disabled={!available.length}>
                  <SelectTrigger className="w-full" aria-label="Produto do balcão"><SelectValue placeholder="Escolher produto"/></SelectTrigger>
                  <SelectContent>{available.map(product=><SelectItem key={product.id} value={product.id}>{product.name} · {brl(product.priceCents)}</SelectItem>)}</SelectContent>
                </Select>
              </label>
              <div className="flex gap-2"><Input aria-label="Quantidade do balcão" type="number" min={1} max={99} value={counterQuantity}
                  onChange={event=>setCounterQuantity(Math.max(1,Math.min(99,Number(event.target.value)||1)))} className="w-24"/>
                <Button type="button" variant="outline" className="h-11 flex-1" disabled={!counterChosen||disabled||busy} onClick={addCounterLine}><Plus className="size-4"/> Adicionar</Button></div>
              <div className="divide-y divide-border/70">{counterCart.map(line=><div key={line.productId} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{line.quantity}× {available.find(item=>item.id===line.productId)?.name}</span>
                <Button type="button" variant="ghost" size="sm" onClick={()=>setCounterCart(old=>old.filter(item=>item.productId!==line.productId))}>Retirar</Button>
              </div>)}</div>
              <div className="flex items-center justify-between border-t pt-3 text-sm font-semibold"><span>Total</span><span>{brl(counterTotal)}</span></div>
              <Button type="submit" className="h-11 w-full" disabled={!counterCart.length||disabled||busy||counterCart.some(line=>!available.some(item=>item.id===line.productId))}>Revisar pedido de balcão</Button>
              {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
            </form>
          </SheetContent>
        </Sheet>
        <Sheet open={tableOrderOpen} onOpenChange={setTableOrderOpen}>
          <SheetTrigger asChild><Button type="button" size="sm" variant="outline" className="h-9 rounded-xl" disabled={disabled}>
            <Plus className="size-4"/> Pedido de mesa
          </Button></SheetTrigger>
          <SheetContent side="right" data-planora-ios-dialog className="w-full max-w-full gap-4 overflow-y-auto p-6 sm:max-w-lg">
            <SheetHeader className="px-0 pt-4"><SheetTitle>Novo pedido de mesa</SheetTitle>
              <SheetDescription>Adicione itens a uma comanda aberta e revise o envio.</SheetDescription>
            </SheetHeader>
            <form className="space-y-4" onSubmit={submitTableOrder}>
              <label className="block space-y-2 text-sm font-medium">Comanda aberta
                <Select value={selectedCheck?.id??""} onValueChange={setCheckId} disabled={!data.checks.length}>
                  <SelectTrigger className="w-full" aria-label="Comanda aberta"><SelectValue placeholder="Selecionar mesa"/></SelectTrigger>
                  <SelectContent>{data.checks.map(check=><SelectItem key={check.id} value={check.id}>
                    {check.guestName} · {data.tables.find(table=>table.id===check.tableId)?.label??"Mesa"}
                  </SelectItem>)}</SelectContent>
                </Select>
              </label>
              {!data.checks.length&&<p className="text-sm text-muted-foreground">Abra primeiro uma comanda na seção Mesas.</p>}
              <label className="block space-y-2 text-sm font-medium">Produto
                <Select value={tableChosen} onValueChange={setTableProduct} disabled={!available.length}>
                  <SelectTrigger className="w-full" aria-label="Produto da mesa"><SelectValue placeholder="Escolher produto"/></SelectTrigger>
                  <SelectContent>{available.map(product=><SelectItem key={product.id} value={product.id}>{product.name} · {brl(product.priceCents)}</SelectItem>)}</SelectContent>
                </Select>
              </label>
              <div className="flex gap-2"><Input aria-label="Quantidade da mesa" type="number" min={1} max={99} value={tableQuantity}
                  onChange={event=>setTableQuantity(Math.max(1,Math.min(99,Math.trunc(Number(event.target.value)||1))))} className="w-24"/>
                <Button type="button" variant="outline" className="h-11 flex-1" disabled={!tableChosen||disabled||busy} onClick={addTableLine}><Plus className="size-4"/> Adicionar</Button></div>
              <div data-food-table-order-lines className="divide-y divide-border/70">{tableCart.map(line=>{
                const label=available.find(item=>item.id===line.productId)?.name??"Produto indisponível"
                return <div key={line.productId} className="space-y-2 py-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 flex-1 break-words">{line.quantity}× {label}</span>
                    <Button type="button" variant="ghost" size="sm"
                      aria-label={"Retirar "+label}
                      onClick={()=>{
                        setTableCart(old=>old.filter(item=>item.productId!==line.productId))
                        setTableNotes(old=>{const next={...old};delete next[line.productId];return next})
                      }}>Retirar</Button>
                  </div>
                  <Input aria-label={"Observação de "+label} maxLength={160}
                    className="min-h-11 rounded-xl text-base" placeholder="Observação opcional, ex.: sem cebola"
                    value={tableNotes[line.productId]??""} disabled={disabled||busy}
                    onChange={event=>setTableNotes(old=>({...old,[line.productId]:event.target.value}))}/>
                </div>
              })}</div>
              <div className="flex items-center justify-between border-t pt-3 text-sm font-semibold"><span>Total</span><span>{brl(tableTotal)}</span></div>
              <Button type="submit" className="h-11 w-full"
                disabled={!selectedCheck||!tableCart.length||tableCart.length>30||disabled||busy||
                  tableCart.some(line=>!available.some(item=>item.id===line.productId))}>
                Revisar pedido da mesa
              </Button>
              {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
            </form>
          </SheetContent>
        </Sheet>
        <Sheet open={zonesOpen} onOpenChange={setZonesOpen}>
          <SheetTrigger asChild><Button size="sm" variant="outline" className="h-9 rounded-lg">
            <MapPin className="size-4"/> Bairros
          </Button></SheetTrigger>
          <SheetContent side="right" className="w-full max-w-full gap-4 overflow-y-auto p-6 sm:max-w-lg">
            <SheetHeader className="px-0 pt-4"><SheetTitle>Bairros de entrega</SheetTitle>
              <SheetDescription>Taxas e prazos cadastrados.</SheetDescription>
            </SheetHeader>
            <DeliveryZones companyId={companyId} zones={data.deliveryZones} disabled={disabled||busy} onChanged={onChanged}/>
          </SheetContent>
        </Sheet>
        <Sheet open={deliveryOpen} onOpenChange={setDeliveryOpen}>
          <SheetTrigger asChild><Button size="sm" className="h-9 rounded-lg" disabled={disabled}>
            <Plus className="size-4"/> Novo pedido
          </Button></SheetTrigger>
          <SheetContent side="right" className="w-full max-w-full gap-4 overflow-y-auto p-6 sm:max-w-lg">
            <SheetHeader className="px-0 pt-4"><SheetTitle>Novo pedido para entrega</SheetTitle>
              <SheetDescription>Preencha os dados e revise antes de confirmar.</SheetDescription>
            </SheetHeader>
            <form className="space-y-3" onSubmit={submitDelivery}>
          <label className="block space-y-1 text-xs font-medium">Cliente<Input className="mt-1" maxLength={80} value={customer} placeholder="Nome do cliente" onChange={e=>setCustomer(e.target.value)} required/></label>
          <label className="block space-y-1 text-xs font-medium">Endereço<Input className="mt-1" maxLength={200} value={address} placeholder="Rua, número e bairro" onChange={e=>setAddress(e.target.value)} required/></label>
          {zones.length>0&&<label className="block space-y-1 text-xs font-medium">Bairro
            <Select value={zone?.id??""} onValueChange={setZoneId}>
              <SelectTrigger aria-label="Bairro do pedido"><SelectValue placeholder="Selecione o bairro"/></SelectTrigger>
              <SelectContent>{zones.map(item=><SelectItem key={item.id} value={item.id}>
                {item.name} · {brl(item.feeCents)} · {item.etaMinutes} min
              </SelectItem>)}</SelectContent>
            </Select>
          </label>}
          <label className="block space-y-1 text-xs font-medium">Produto
            <Select value={chosen} onValueChange={setProduct}><SelectTrigger className="mt-1"><SelectValue placeholder="Escolher"/></SelectTrigger><SelectContent>{available.map(x=><SelectItem key={x.id} value={x.id}>{x.name} · {brl(x.priceCents)}</SelectItem>)}</SelectContent></Select></label>
          <div className="flex gap-2"><Input type="number" min={1} max={99} aria-label="Quantidade" value={quantity} onChange={e=>setQuantity(Math.min(99,Math.max(1,Number(e.target.value)||1)))} className="w-20"/>
            <Button type="button" variant="outline" disabled={!chosen||disabled||busy} onClick={addLine} className="h-10 flex-1 rounded-xl"><Plus className="size-4"/> Adicionar item</Button></div>
          <div className="space-y-1">{cart.map(line=><div key={line.productId} className="flex justify-between text-xs"><span>{line.quantity}× {available.find(x=>x.id===line.productId)?.name}</span><Button data-food-text-action type="button" variant="ghost" size="xs" className="h-7 rounded-lg px-2 text-[11px] text-muted-foreground" onClick={()=>setCart(old=>old.filter(x=>x.productId!==line.productId))}>Retirar</Button></div>)}</div>
          {zone&&<p className="text-xs text-muted-foreground">Taxa {brl(zone.feeCents)} · Previsão de {zone.etaMinutes} minutos</p>}
          <div className="flex justify-between border-t pt-3 text-sm font-semibold"><span>Total</span><span>{brl(total)}</span></div>
          <Button type="submit" disabled={disabled||busy||needsZone||!cart.length||cart.some(line=>!available.some(p=>p.id===line.productId))||!customer.trim()||!address.trim()} className="h-10 w-full rounded-xl">Revisar pedido</Button>
        </form>
            {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
          </SheetContent>
        </Sheet>
      </div>
    </div>
    <Card className="gap-0 rounded-xl border-border/70 bg-white py-0 shadow-none">
      <CardContent data-food-group className="space-y-3 p-4 sm:p-5">
        {data.orders.length===0?<FoodEmptyArtwork kind="orders" heading="Nenhum pedido confirmado" description="Os novos pedidos do restaurante aparecerão aqui."/>:
          data.orders.map(item=>{
            const next=nextStatus(item)
            const canDispatch=next!=="dispatched"||Boolean(item.courierId)
            const needsReplacement=item.status==="dispatched"&&!item.courierId&&!item.deliveryFailure
            const canAssign=item.channel==="delivery"&&(!["dispatched","delivered","cancelled"].includes(item.status)||needsReplacement)
            return <div data-food-row key={item.id} className="rounded-xl border border-border/65 bg-white p-4 transition-colors hover:border-border">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-sm font-semibold">{item.channel==="table"?"Mesa "+(item.tableNumber??"?"):item.channel==="counter"?"Balcão":"Entrega"} · {item.customerName}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{brl(item.totalCents)} · {new Date(item.createdAt).toLocaleString("pt-BR")}</p></div>
                <Badge variant={item.status==="ready"||item.status==="delivered"?"success":"secondary"}>{item.deliveryReturnedAt?"Retornou":item.deliveryFailure?"Aguardando retorno":statusText[item.status]??item.status}</Badge>
              </div>
              {item.deliveryZone&&<p className="mt-2 text-xs text-muted-foreground">
                {item.deliveryZone} · Taxa {brl(item.deliveryFeeCents)}
                {item.deliveryEtaAt&&" · Previsão "+new Date(item.deliveryEtaAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}
              </p>}
              {item.deliveryFailure&&<div className="mt-2 space-y-2">
                <p className="break-words text-xs text-muted-foreground">Motivo: {item.deliveryFailure}</p>
                {!item.deliveryReturnedAt&&<Button size="sm" variant="outline" disabled={disabled||busy}
                  onClick={()=>ask("Confirmar retorno","Confirme que o restaurante recebeu o pedido de volta.",
                    ()=>foodClient.returnDelivery(companyId,item.id))}>Confirmar retorno</Button>}
              </div>}
              {canAssign&&data.couriers.length>0&&
                <div data-food-wrap className="mt-3 flex max-w-md items-center gap-2"><Truck className="size-4 text-muted-foreground"/>
                  <Select value={assigned[item.id]??item.courierId??""} onValueChange={value=>setAssigned(old=>({...old,[item.id]:value}))}>
                    <SelectTrigger aria-label={"Entregador do pedido "+item.id} className="flex-1"><SelectValue placeholder="Escolher entregador"/></SelectTrigger>
                    <SelectContent>{data.couriers.map(c=><SelectItem key={c.userId} value={c.userId}>{c.email}</SelectItem>)}</SelectContent>
                  </Select>
                  <Button variant="outline" disabled={disabled||busy||!(assigned[item.id]??item.courierId)} onClick={()=>ask("Atribuir entrega","Este entregador receberá acesso ao endereço do pedido.",()=>foodClient.assign(companyId,item.id,assigned[item.id]??item.courierId??""))}>Atribuir</Button>
                </div>}
              {needsReplacement&&<p className="mt-2 text-xs text-amber-800">O entregador anterior perdeu acesso. Atribua um substituto para concluir.</p>}
              {next&&<div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" disabled={disabled||busy||!canDispatch} onClick={()=>ask(nextLabel[next],"Confirme que a etapa foi realmente concluída.",()=>foodClient.status(companyId,item.id,next))}>{nextLabel[next]}</Button>
                {["confirmed","preparing"].includes(item.status)&&<Button size="sm" variant="outline" disabled={disabled||busy} onClick={()=>ask("Cancelar pedido?","O cancelamento será registrado. A comanda já pode ter sido impressa.",()=>foodClient.status(companyId,item.id,"cancelled"))}>Cancelar</Button>}
                {next==="dispatched"&&!canDispatch&&<span className="text-xs text-amber-700">Atribua um entregador primeiro.</span>}
              </div>}
            </div>
          })}
        {(data.ordersPage>1||data.hasMoreOrders)&&<nav aria-label="Paginação de pedidos" className="flex items-center justify-between gap-2">
          <Button variant="outline" size="sm" disabled={busy||loading||data.ordersPage===1} onClick={()=>onPageChange(data.ordersPage-1)}>Anterior</Button>
          <span className="text-xs text-muted-foreground">Página {data.ordersPage}</span>
          <Button variant="outline" size="sm" disabled={busy||loading||!data.hasMoreOrders} onClick={()=>onPageChange(data.ordersPage+1)}>Próxima</Button>
        </nav>}
      </CardContent>
    </Card>
    {error&&<p role="alert" className="text-sm text-destructive xl:col-span-2">{error}</p>}
    <Dialog open={Boolean(confirm)} onOpenChange={open=>{if(!open&&!busy)setConfirm(null)}}>
      <DialogContent className="gap-4"><DialogTitle>{confirm?.title}</DialogTitle><DialogDescription>{confirm?.description}</DialogDescription>
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={()=>setConfirm(null)}>Voltar</Button><Button disabled={busy} onClick={()=>{if(confirm)void run(confirm.run)}}>Confirmar</Button></div>
      </DialogContent>
    </Dialog>
  </div>
}
