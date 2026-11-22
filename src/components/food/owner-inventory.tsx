import { FoodStockControl } from "./stock-control"
import { FoodEmptyArtwork } from "./food-artwork"
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"
import { AlertTriangle, ClipboardList, PackageCheck, Plus, RefreshCw } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { foodClient, type FoodInventory, type FoodProduct, type FoodStockItem } from "@/lib/api/food"

type Props={companyId:string;products:FoodProduct[];disabled:boolean;onChanged:()=>Promise<void>}
type Adjustment={item:FoodStockItem;direction:"in"|"out";amount:string;note:string}
const unitName:Record<string,string>={g:"g",ml:"ml",un:"un."}
const integer=(s:string)=>/^\d{1,9}$/.test(s)?Number(s):null

export function FoodOwnerInventory({companyId,products,disabled,onChanged}:Props){
  const [control,setControl]=useState<{item:FoodStockItem|null}|null>(null)
  const [itemOpen,setItemOpen]=useState(false)
  const [recipeOpen,setRecipeOpen]=useState(false)
  const [inventory,setInventory]=useState<FoodInventory|null>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [name,setName]=useState("")
  const [unit,setUnit]=useState<"g"|"ml"|"un">("g")
  const [minimum,setMinimum]=useState("0")
  const [product,setProduct]=useState("")
  const [stock,setStock]=useState("")
  const [recipeQuantity,setRecipeQuantity]=useState("")
  const [adjust,setAdjust]=useState<Adjustment|null>(null)
  const [unlink,setUnlink]=useState<{productId:string;stockItemId:string;stockName:string}|null>(null)
  const [busy,setBusy]=useState(false)
  const lock=useRef(false)

  const refresh=useCallback(async()=>{
    setLoading(true)
    try{const result=await foodClient.inventory(companyId);setInventory(result.inventory);setError("")}
    catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível consultar o estoque.")}
    finally{setLoading(false)}
  },[companyId])
  useEffect(()=>{void refresh()},[refresh])
  async function save(action:()=>Promise<unknown>,after?:()=>void){
    if(lock.current||disabled)return
    lock.current=true;setBusy(true);setError("")
    try{
      await action()
      after?.()
      await Promise.all([refresh(),onChanged()])
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível salvar. Confira os registros antes de tentar novamente.")}
    finally{setBusy(false);lock.current=false}
  }
  function addItem(event:FormEvent){
    event.preventDefault()
    const min=integer(minimum)
    if(min===null||!name.trim()){setError("Informe um nome e limite mínimo inteiro válido.");return}
    const key=crypto.randomUUID()
    void save(()=>foodClient.createStockItem(companyId,{name:name.trim(),unit,minimumQuantity:min,idempotencyKey:key}),()=>{setName("");setMinimum("0");setItemOpen(false)})
  }
  function addRecipe(event:FormEvent){
    event.preventDefault()
    const selected=products.find(x=>x.id===product)??products[0]
    const ingredient=inventory?.items.find(x=>x.id===stock)??inventory?.items[0]
    const qty=integer(recipeQuantity)
    if(!selected||!ingredient||qty===null||qty===0){setError("Selecione produto, ingrediente e consumo inteiro acima de zero.");return}
    const key=crypto.randomUUID()
    void save(()=>foodClient.setRecipe(companyId,selected.id,{stockItemId:ingredient.id,quantityPerUnit:qty,idempotencyKey:key}),()=>{setRecipeQuantity("");setRecipeOpen(false)})
  }
  function submitAdjustment(event:FormEvent){
    event.preventDefault()
    if(!adjust)return
    const qty=integer(adjust.amount)
    if(!qty||adjust.note.trim().length<4){setError("Digite uma quantidade inteira e uma justificativa de quatro caracteres ou mais.");return}
    const delta=adjust.direction==="in"?qty:-qty
    const reason=delta>0?"purchase":"waste"
    const itemId=adjust.item.id,note=adjust.note.trim(),key=crypto.randomUUID()
    void save(()=>foodClient.adjustStock(companyId,itemId,{delta,reason,note,idempotencyKey:key}),()=>setAdjust(null))
  }

  const selectedProduct=products.find(x=>x.id===product)??products[0]
  const linked=inventory?.recipes.filter(x=>x.productId===selectedProduct?.id)??[]
  return <section className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-base font-semibold">Estoque e fichas técnicas</h2>
        <p className="mt-1 text-xs text-muted-foreground">Controle por unidade, grama ou mililitro. A baixa ocorre no servidor ao confirmar cada pedido.</p></div>
      <div className="flex flex-wrap gap-2">
        <Sheet open={itemOpen} onOpenChange={value=>{setItemOpen(value);setError("")}}>
          <SheetTrigger asChild><Button size="sm" className="h-9 rounded-lg" disabled={disabled}><Plus className="size-4"/> Novo ingrediente</Button></SheetTrigger>
          <SheetContent side="right" className="w-full max-w-full gap-4 overflow-y-auto p-6 sm:max-w-lg">
            <SheetHeader className="px-0 pt-4"><SheetTitle>Novo ingrediente</SheetTitle>
              <SheetDescription>Unidade e alerta de estoque mínimo.</SheetDescription>
            </SheetHeader>
            <form onSubmit={addItem} className="space-y-3">
            <label className="block space-y-1.5 text-xs font-medium">Nome
              <Input value={name} maxLength={80} onChange={e=>setName(e.target.value)} placeholder="Ex.: Farinha" required/></label>
            <label className="block space-y-1.5 text-xs font-medium">Unidade
              <Select value={unit} onValueChange={value=>setUnit(value as "g"|"ml"|"un")}>
                <SelectTrigger><SelectValue/></SelectTrigger>
                <SelectContent><SelectItem value="g">Gramas (g)</SelectItem><SelectItem value="ml">Mililitros (ml)</SelectItem><SelectItem value="un">Unidades</SelectItem></SelectContent>
              </Select></label>
            <label className="block space-y-1.5 text-xs font-medium">Alerta de estoque mínimo
              <Input inputMode="numeric" type="number" min={0} max={1000000000} value={minimum} onChange={e=>setMinimum(e.target.value)} required/></label>
            <Button type="submit" className="w-full" disabled={disabled||busy||!name.trim()}><Plus className="size-4"/> Cadastrar ingrediente</Button>
          </form>
            {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
          </SheetContent>
        </Sheet>
        <Sheet open={recipeOpen} onOpenChange={value=>{setRecipeOpen(value);setError("")}}>
          <SheetTrigger asChild><Button size="sm" variant="outline" className="h-9 rounded-lg">Fichas técnicas</Button></SheetTrigger>
          <SheetContent side="right" className="w-full max-w-full gap-4 overflow-y-auto p-6 sm:max-w-lg">
            <SheetHeader className="px-0 pt-4"><SheetTitle>Ficha técnica do produto</SheetTitle>
              <SheetDescription>Consumo automático de ingredientes por unidade vendida.</SheetDescription>
            </SheetHeader>
            <div className="space-y-3">
            <p className="text-xs text-muted-foreground">Defina quanto ingrediente cada unidade vendida consome. Produtos sem ficha técnica não têm baixa automática.</p>
            {products.length===0?<p className="text-xs text-muted-foreground">Cadastre produtos no Cardápio antes de criar fichas.</p>:<form onSubmit={addRecipe} className="space-y-3">
              <label className="block space-y-1.5 text-xs font-medium">Produto
                <Select value={selectedProduct?.id??""} onValueChange={setProduct}>
                  <SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{products.map(x=><SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}</SelectContent>
                </Select></label>
              {linked.length>0&&<div className="space-y-1 rounded-xl border border-border bg-muted/30 p-3.5">{linked.map(x=>{
                const item=inventory?.items.find(i=>i.id===x.stockItemId)
                return <div key={x.stockItemId} className="flex items-center justify-between gap-2 py-1 text-xs">
                  <span>{item?.name??"Ingrediente"} · {x.quantityPerUnit} {item?.unit??""}/produto</span>
                  <Button data-food-text-action type="button" size="xs" variant="ghost" className="h-7 rounded-lg px-2 text-[11px] font-medium text-rose-700"
                    disabled={disabled||busy} onClick={()=>setUnlink({productId:selectedProduct!.id,stockItemId:x.stockItemId,stockName:item?.name??"ingrediente"})}>Retirar</Button>
                </div>
              })}</div>}
              <label className="block space-y-1.5 text-xs font-medium">Ingrediente
                <Select value={inventory?.items.some(i=>i.id===stock)?stock:inventory?.items[0]?.id??""} onValueChange={setStock} disabled={!inventory?.items.length}>
                  <SelectTrigger><SelectValue placeholder="Ingrediente"/></SelectTrigger><SelectContent>{inventory?.items.map(x=><SelectItem key={x.id} value={x.id}>{x.name} ({x.unit})</SelectItem>)}</SelectContent>
                </Select></label>
              <label className="block space-y-1.5 text-xs font-medium">Consumo por unidade vendida
                <Input inputMode="numeric" type="number" min={1} max={100000000} placeholder="Ex.: 180" value={recipeQuantity} onChange={e=>setRecipeQuantity(e.target.value)} required/></label>
              <Button type="submit" variant="outline" className="w-full" disabled={disabled||busy||!inventory?.items.length}>Salvar consumo</Button>
            </form>}
          </div>
            {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
          </SheetContent>
        </Sheet>
        <Button variant="outline" size="sm" disabled={disabled||loading||(inventory?.items.length??0)<2}
          onClick={()=>setControl({item:null})}>Produção em lote</Button>
        <Button variant="outline" size="sm" disabled={loading} onClick={()=>void refresh()}><RefreshCw className="size-4"/> Atualizar</Button>
      </div>
    </div>
    {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {inventory&&inventory.lowCount>0&&<p role="status" className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
      <AlertTriangle className="size-4"/>{inventory.lowCount} ingrediente(s) no nível mínimo ou abaixo dele.</p>}
    <div className="min-w-0 space-y-4">
      <div className="space-y-4">
        <Card className="gap-4 rounded-xl border-border/70 bg-white shadow-none">
          <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><PackageCheck className="size-4 text-muted-foreground"/> Ingredientes cadastrados</CardTitle></CardHeader>
          <CardContent data-food-group className="space-y-2">
            {loading&&!inventory?<p role="status" className="py-5 text-sm text-muted-foreground">Carregando estoque...</p>:
              !inventory?.items.length?<FoodEmptyArtwork kind="inventory" heading="Nenhum ingrediente cadastrado" description="Use Novo ingrediente para começar."/>:
              inventory.items.map(item=><div data-food-row key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3.5">
                <div className="min-w-0"><p className="text-sm font-semibold">{item.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Limite de alerta: {item.minimumQuantity} {unitName[item.unit]}</p></div>
                <div className="flex items-center gap-2">
                  <div className="text-right"><p className="text-sm font-semibold">{item.quantity} {unitName[item.unit]}</p>
                    <Badge variant={item.quantity<=item.minimumQuantity?"destructive":"secondary"}>{item.quantity<=item.minimumQuantity?"Baixo":"Disponível"}</Badge></div>
                  <Button variant="outline" size="sm" disabled={disabled||busy}
                    onClick={()=>setAdjust({item,direction:"in",amount:"",note:""})}>Movimentar</Button>
                  <Button variant="ghost" size="sm" disabled={disabled||busy} onClick={()=>setControl({item})}>Conferir</Button>
                </div>
              </div>)}
          </CardContent>
        </Card>
        <Card className="gap-4 rounded-xl border-border/70 bg-white shadow-none"><CardHeader><CardTitle className="flex items-center gap-2 text-sm"><ClipboardList className="size-4 text-muted-foreground"/> Últimas movimentações</CardTitle></CardHeader>
          <CardContent data-food-group className="space-y-2">
            {!inventory?.movements.length?<FoodEmptyArtwork kind="inventory" heading="Nenhuma movimentação registrada" description="Entradas e saídas aparecerão aqui."/>:
              inventory.movements.slice(0,35).map(entry=><div data-food-row key={entry.id} className="flex justify-between gap-4 border-b border-border py-2.5 text-xs last:border-0">
                <div><p className="font-medium">{entry.stockName}</p><p className="mt-1 text-muted-foreground">
                  {entry.reason==="purchase"?"Compra":entry.reason==="waste"?"Perda":entry.reason==="correction"?"Correção":entry.reason==="sale"?"Pedido confirmado":"Pedido cancelado"}
                  {" · "}{new Date(entry.createdAt).toLocaleString("pt-BR")}
                </p>{entry.note&&<p className="break-words text-muted-foreground">{entry.note}</p>}</div>
                <span className={"shrink-0 font-semibold "+(entry.delta<0?"text-rose-700":"text-emerald-700")}>
                  {entry.delta>0?"+":""}{entry.delta}</span>
              </div>)}
          </CardContent></Card>
      </div>
    </div>
    {control&&inventory&&<FoodStockControl companyId={companyId} items={inventory.items} item={control.item}
      disabled={disabled||busy} onClose={()=>setControl(null)}
      onChanged={async()=>{await Promise.all([refresh(),onChanged()])}}/>}
    <Dialog open={Boolean(adjust)} onOpenChange={open=>{if(!open&&!busy)setAdjust(null)}}>
      <DialogContent className="max-w-sm gap-4"><DialogTitle>Movimentar {adjust?.item.name}</DialogTitle>
        <DialogDescription>Registre a quantidade física real. Cada movimentação fica vinculada ao seu usuário. A quantidade não pode ficar negativa.</DialogDescription>
        {adjust&&<form className="space-y-3" onSubmit={submitAdjustment}>
          <Select value={adjust.direction} onValueChange={value=>setAdjust({...adjust,direction:value as "in"|"out"})}>
            <SelectTrigger aria-label="Tipo de movimento"><SelectValue/></SelectTrigger>
            <SelectContent><SelectItem value="in">Entrada / Compra</SelectItem><SelectItem value="out">Saída / Perda</SelectItem></SelectContent>
          </Select>
          <Input inputMode="numeric" type="number" min={1} max={1000000000} aria-label="Quantidade" placeholder={"Quantidade em "+adjust.item.unit}
            value={adjust.amount} onChange={e=>setAdjust({...adjust,amount:e.target.value})} required/>
          <Input aria-label="Justificativa" maxLength={160} placeholder="Ex.: Recebimento conferido" value={adjust.note}
            onChange={e=>setAdjust({...adjust,note:e.target.value})} required/>
          <Button type="submit" className="w-full" disabled={disabled||busy||adjust.note.trim().length<4}>Confirmar movimentação</Button>
        </form>}
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(unlink)} onOpenChange={open=>{if(!open&&!busy)setUnlink(null)}}>
      <DialogContent className="max-w-sm gap-4"><DialogTitle>Remover ingrediente da ficha?</DialogTitle>
        <DialogDescription>O produto deixará de descontar {unlink?.stockName} nos próximos pedidos. Consumos anteriores permanecem registrados.</DialogDescription>
        <div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={()=>setUnlink(null)}>Voltar</Button>
          <Button disabled={disabled||busy} onClick={()=>{if(unlink){const key=crypto.randomUUID();void save(()=>foodClient.setRecipe(companyId,unlink.productId,{stockItemId:unlink.stockItemId,quantityPerUnit:0,idempotencyKey:key}),()=>setUnlink(null))}}}>Remover vínculo</Button>
        </div>
      </DialogContent>
    </Dialog>
  </section>
}
