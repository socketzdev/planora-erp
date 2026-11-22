import { useEffect, useState, type FormEvent } from "react"
import { Plus, ShoppingBag, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { brl, foodClient, type FoodCourierOrderCatalog, type FoodOrderItem } from "@/lib/api/food"

type Props={
  companyId:string;open:boolean;onOpenChange:(value:boolean)=>void
  onCreated:()=>void
}

export function FoodCourierOrderCreator({companyId,open,onOpenChange,onCreated}:Props){
  const [catalog,setCatalog]=useState<FoodCourierOrderCatalog|null>(null)
  const [loading,setLoading]=useState(false)
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState("")
  const [customer,setCustomer]=useState("")
  const [address,setAddress]=useState("")
  const [zoneId,setZoneId]=useState("")
  const [productId,setProductId]=useState("")
  const [quantity,setQuantity]=useState(1)
  const [cart,setCart]=useState<FoodOrderItem[]>([])
  const [requestKey,setRequestKey]=useState(()=>crypto.randomUUID())

  useEffect(()=>{
    if(!open)return
    let active=true
    setLoading(true);setError("")
    foodClient.courierOrderCatalog(companyId).then(response=>{
      if(active){setCatalog(response.catalog);setError("");setLoading(false)}
    }).catch(reason=>{
      if(active){setCatalog(null);setError(reason instanceof Error?reason.message:"Falha ao consultar o cardápio.");setLoading(false)}
    })
    return()=>{active=false}
  },[companyId,open])

  const available=catalog?.products.filter(item=>Boolean(item.active)&&Boolean(item.stockAvailable))??[]
  const selected=available.find(item=>item.id===productId)??available[0]
  const zone=catalog?.deliveryZones.find(item=>item.id===zoneId)
  const needsZone=Boolean(catalog?.deliveryZones.length)&&!zone
  const subtotal=cart.reduce((sum,line)=>sum+line.quantity*(available.find(item=>item.id===line.productId)?.priceCents??0),0)
  const total=subtotal+(zone?.feeCents??0)
  function addProduct(){
    if(!selected||quantity<1)return
    setCart(old=>{
      const current=old.find(line=>line.productId===selected.id)
      if(current)return old.map(line=>line.productId===selected.id?{...line,quantity:Math.min(99,line.quantity+quantity)}:line)
      return [...old,{productId:selected.id,quantity}]
    })
    setRequestKey(crypto.randomUUID())
  }
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(saving||!catalog?.canWrite||!cart.length||needsZone||customer.trim().length<2||address.trim().length<8)return
    setSaving(true);setError("")
    try{
      await foodClient.deliveryOrder(companyId,customer.trim(),address.trim(),cart,requestKey,
        zone?{deliveryZoneId:zone.id,expectedDeliveryFeeCents:zone.feeCents}:undefined)
      setCustomer("");setAddress("");setZoneId("");setCart([])
      setRequestKey(crypto.randomUUID())
      onOpenChange(false);onCreated()
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível criar o pedido. Confira os dados e tente novamente.")}
    finally{setSaving(false)}
  }
  return <Sheet open={open} onOpenChange={value=>{if(!saving)onOpenChange(value)}}>
    <SheetContent side="right" data-planora-ios-dialog data-food-courier-order className="w-full max-w-full gap-4 overflow-y-auto p-5 sm:max-w-xl sm:p-7">
      <SheetHeader className="px-0 pt-5 text-left">
        <SheetTitle className="flex items-center gap-2"><ShoppingBag className="size-5 text-primary"/> Novo pedido de delivery</SheetTitle>
        <SheetDescription>Escolha os itens e envie o pedido para a operação do restaurante. A gerência controla a atribuição e o despacho.</SheetDescription>
      </SheetHeader>
      {loading?<div role="status" className="space-y-3"><Skeleton className="h-12 w-full"/><Skeleton className="h-12 w-full"/><Skeleton className="h-48 w-full"/></div>:
        catalog?<form onSubmit={event=>void submit(event)} className="space-y-5 pb-8">
          {!catalog.canWrite&&<p role="alert" className="text-sm text-destructive">A licença do restaurante não permite criar pedidos no momento.</p>}
          <div className="grid gap-4">
            <label className="space-y-2 text-sm font-medium">Cliente
              <Input required maxLength={80} placeholder="Nome do cliente" autoComplete="off" value={customer}
                onChange={event=>{setCustomer(event.target.value);setRequestKey(crypto.randomUUID())}}/>
            </label>
            <label className="space-y-2 text-sm font-medium">Endereço de entrega
              <Input required maxLength={200} placeholder="Rua, número e bairro" autoComplete="street-address" value={address}
                onChange={event=>{setAddress(event.target.value);setRequestKey(crypto.randomUUID())}}/>
            </label>
            {catalog.deliveryZones.length>0&&<label className="space-y-2 text-sm font-medium">Bairro de entrega
              <Select value={zoneId} onValueChange={value=>{setZoneId(value);setRequestKey(crypto.randomUUID())}}>
                <SelectTrigger className="w-full" aria-label="Bairro de entrega"><SelectValue placeholder="Escolher bairro"/></SelectTrigger>
                <SelectContent>{catalog.deliveryZones.map(item=><SelectItem key={item.id} value={item.id}>{item.name} · {brl(item.feeCents)}</SelectItem>)}</SelectContent>
              </Select>
            </label>}
          </div>
          <div className="space-y-3 rounded-2xl border border-border/80 bg-muted/20 p-4">
            <p className="text-sm font-semibold">Produtos</p>
            <Select value={selected?.id??""} onValueChange={setProductId} disabled={!available.length}>
              <SelectTrigger className="w-full" aria-label="Produto"><SelectValue placeholder="Selecionar produto"/></SelectTrigger>
              <SelectContent>{available.map(item=><SelectItem key={item.id} value={item.id}>{item.name} · {brl(item.priceCents)}</SelectItem>)}</SelectContent>
            </Select>
            <div className="flex items-center gap-2">
              <Input type="number" min={1} max={99} className="w-24" aria-label="Quantidade" value={quantity}
                onChange={event=>setQuantity(Math.min(99,Math.max(1,Number(event.target.value)||1)))}/>
              <Button type="button" variant="outline" className="h-11 flex-1" disabled={!selected||!catalog.canWrite||saving} onClick={addProduct}><Plus className="size-4"/> Adicionar item</Button>
            </div>
            {!available.length&&<p className="text-xs text-muted-foreground">Não há produtos ativos e disponíveis.</p>}
          </div>
          <div className="space-y-1">
            {cart.length===0?<p className="py-4 text-center text-xs text-muted-foreground">Adicione pelo menos um produto.</p>:
              cart.map(line=><div key={line.productId} className="flex items-center justify-between gap-2 rounded-xl px-2 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{line.quantity}× {available.find(item=>item.id===line.productId)?.name??"Indisponível"}</span>
                <span className="shrink-0 tabular-nums">{brl(line.quantity*(available.find(item=>item.id===line.productId)?.priceCents??0))}</span>
                <Button type="button" size="icon" variant="ghost" aria-label="Remover produto" disabled={saving}
                  onClick={()=>{setCart(old=>old.filter(item=>item.productId!==line.productId));setRequestKey(crypto.randomUUID())}}><Trash2 className="size-4"/></Button>
              </div>)}
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
            <span className="text-sm font-medium">Total estimado</span><strong className="text-xl tabular-nums">{brl(total)}</strong>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">Os preços e taxas são conferidos novamente pelo servidor ao confirmar o pedido.</p>
          {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="h-12 w-full rounded-xl" disabled={saving||!catalog.canWrite||!cart.length||needsZone||
            cart.some(line=>!available.some(item=>item.id===line.productId))||customer.trim().length<2||address.trim().length<8}>
            {saving?"Enviando pedido...":"Confirmar pedido"}
          </Button>
        </form>:<p role="alert" className="text-sm text-destructive">{error||"Cardápio indisponível."}</p>}
    </SheetContent>
  </Sheet>
}
