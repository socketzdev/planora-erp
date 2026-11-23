import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react"
import { CheckCircle2, Minus, Plus, Search, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { brl, foodClient, FOOD_PIZZA_SIZES, type FoodCategory, type FoodOrderItem, type FoodProduct } from "@/lib/api/food"

type PreviewLine = { id:string; name:string; quantity:number; priceCents:number; note:string }
type PendingAttempt = { key:string; items:FoodOrderItem[]; preview:PreviewLine[] }
export type FoodTableOrderDraft = {
  quantities:Record<string,number>
  notes:Record<string,string>
  pendingAttempt:PendingAttempt|null
  uncertain:boolean
}
export const emptyFoodTableOrderDraft=():FoodTableOrderDraft=>({
  quantities:{},notes:{},pendingAttempt:null,uncertain:false,
})
export type FoodTableOrderActions={review:()=>void;focusSearch:()=>void}

type Props={
  companyId:string
  checkId:string
  tableNumber:number
  guestName:string|null
  products:FoodProduct[]
  categories:FoodCategory[]
  disabled:boolean
  draft:FoodTableOrderDraft
  onDraftChange:(next:FoodTableOrderDraft)=>void
  onReviewChange:(reviewing:boolean)=>void
  onBusyChange:(busy:boolean)=>void
  onChanged:()=>Promise<void>
}

// The same tenant-scoped, audited order endpoint is used by owner, manager and waiter.
// Prices, inventory, access rights and print jobs are authoritative only on the server.
export const FoodTableOrderComposer=forwardRef<FoodTableOrderActions,Props>(function FoodTableOrderComposer({
  companyId,checkId,tableNumber,guestName,products,categories,disabled,
  draft,onDraftChange,onReviewChange,onBusyChange,onChanged,
},ref){
  const [search,setSearch]=useState("")
  const [category,setCategory]=useState("all")
  const [reviewing,setReviewing]=useState(Boolean(draft.uncertain))
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  const [notice,setNotice]=useState("")
  const lock=useRef(false)
  const searchRef=useRef<HTMLInputElement>(null)
  useEffect(()=>{onReviewChange(reviewing)},[reviewing,onReviewChange])

  const active=products.filter(product=>Boolean(product.active))
  const available=(product:FoodProduct)=>product.stockAvailable!==false&&product.stockAvailable!==0
  const lines=active.filter(product=>(draft.quantities[product.id]??0)>0)
    .sort((a,b)=>a.size&&b.size&&a.categoryId===b.categoryId&&a.baseName===b.baseName
      ?FOOD_PIZZA_SIZES.indexOf(a.size)-FOOD_PIZZA_SIZES.indexOf(b.size):0)
    .map(product=>({
    product,quantity:draft.quantities[product.id],note:draft.notes[product.id]?.trim()??"",
  }))
  const missing=Object.keys(draft.quantities).some(id=>
    draft.quantities[id]>0&&!active.some(product=>product.id===id))
  const count=lines.reduce((sum,line)=>sum+line.quantity,0)
  const total=lines.reduce((sum,line)=>sum+line.quantity*line.product.priceCents,0)
  const visible=active.filter(product=>
    (category==="all"||product.categoryId===category)&&
    product.name.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR")))
  // Separate variants remain distinct product IDs for server pricing, stock,
  // notes, and printer snapshots. The sheet groups only their presentation.
  const groups=visible.reduce<Array<{key:string;label:string;sized:boolean;products:FoodProduct[]}>>((all,product)=>{
    const sized=Boolean(product.size)
    const label=sized?(product.baseName??product.name):product.name
    const key=sized?product.categoryId+":"+label:product.id
    const existing=all.find(group=>group.key===key)
    if(existing)existing.products.push(product)
    else all.push({key,label,sized,products:[product]})
    return all
  },[]).map(group=>({...group,products:group.sized?
    [...group.products].sort((a,b)=>FOOD_PIZZA_SIZES.indexOf(a.size!)-FOOD_PIZZA_SIZES.indexOf(b.size!)):
    group.products}))
  const categoryOptions=categories.filter(item=>active.some(product=>product.categoryId===item.id))
  const uncertain=Boolean(draft.uncertain&&draft.pendingAttempt)
  const preview:PreviewLine[]=uncertain
    ?draft.pendingAttempt!.preview
    :lines.map(({product,quantity,note})=>({
      id:product.id,name:product.name,quantity,priceCents:product.priceCents,note,
    }))
  const reviewedTotal=preview.reduce((sum,item)=>sum+item.priceCents*item.quantity,0)

  function resetNotice(){setError("");setNotice("")}
  function changeQuantity(product:FoodProduct,delta:number){
    if(busy||reviewing||disabled||uncertain||(!available(product)&&delta>0))return
    const previous=draft.quantities[product.id]??0
    if(delta>0&&previous===0&&lines.length>=30){
      setError("O pedido permite até 30 produtos diferentes.");return
    }
    const next=Math.max(0,Math.min(99,previous+delta))
    if(next===previous)return
    const quantities={...draft.quantities,[product.id]:next}
    const notes={...draft.notes}
    if(next===0)delete notes[product.id]
    onDraftChange({...draft,quantities,notes,pendingAttempt:null,uncertain:false})
    resetNotice()
  }
  function updateNote(id:string,value:string){
    if(busy||reviewing||disabled||uncertain)return
    onDraftChange({...draft,notes:{...draft.notes,[id]:value.slice(0,160)},pendingAttempt:null})
    resetNotice()
  }
  function clearItems(){
    if(busy||reviewing||disabled||uncertain)return
    onDraftChange(emptyFoodTableOrderDraft())
    resetNotice()
  }
  function removeMissing(){
    if(busy||disabled||uncertain)return
    const valid=new Set(active.map(product=>product.id))
    onDraftChange({...draft,
      quantities:Object.fromEntries(Object.entries(draft.quantities).filter(([id])=>valid.has(id))),
      notes:Object.fromEntries(Object.entries(draft.notes).filter(([id])=>valid.has(id))),
      pendingAttempt:null,uncertain:false,
    })
    resetNotice()
  }
  function review(){
    if(disabled||busy)return
    if(uncertain){setReviewing(true);return}
    if(missing){setError("O cardápio mudou. Remova os itens que não estão mais disponíveis.");return}
    if(lines.length===0){setError("Selecione um produto para continuar.");searchRef.current?.focus();return}
    if(lines.some(({product})=>!available(product))){
      setError("Um produto selecionado está indisponível. Ajuste o pedido.");return
    }
    resetNotice()
    setReviewing(true)
  }
  function focusSearch(){
    if(busy||uncertain)return
    if(reviewing)setReviewing(false)
    window.requestAnimationFrame(()=>searchRef.current?.focus())
  }
  useImperativeHandle(ref,()=>({focusSearch,review}))

  async function confirm(){
    if(lock.current||busy||disabled||!reviewing)return
    if(!uncertain&&(lines.length===0||lines.length>30||missing||
      lines.some(({product,quantity})=>!available(product)||quantity<1||quantity>99))){
      setError("Revise a disponibilidade e as quantidades antes de enviar.");return
    }
    // Save the exact payload and key BEFORE the request. An unknown ACK can be
    // retried unchanged, even after closing and reopening the table sheet.
    const attempt:PendingAttempt=uncertain
      ?draft.pendingAttempt!
      :{
        key:crypto.randomUUID(),
        items:lines.map(({product,quantity,note})=>({
          productId:product.id,quantity,...(note?{note}:{}),
        })),
        preview:lines.map(({product,quantity,note})=>({
          id:product.id,name:product.name,quantity,priceCents:product.priceCents,note,
        })),
      }
    onDraftChange({...draft,pendingAttempt:attempt,uncertain:false})
    lock.current=true
    setBusy(true)
    onBusyChange(true)
    setError("")
    try{
      const result=await foodClient.order(companyId,{
        channel:"table",checkId,confirmed:true,idempotencyKey:attempt.key,items:attempt.items,
      })
      if(!result?.order?.id||!Number.isSafeInteger(result.order.totalCents)){
        throw new Error("O servidor não confirmou o número do pedido.")
      }
      onDraftChange(emptyFoodTableOrderDraft())
      setReviewing(false)
      setSearch("")
      setCategory("all")
      setNotice("Pedido confirmado: "+brl(result.order.totalCents)+". Enviado à fila de impressão.")
      try{await onChanged()}catch{
        setNotice("Pedido confirmado no servidor. Atualize para consultar o histórico.")
      }
    }catch(reason){
      const code=(reason as {code?:string})?.code
      if(!code||code==="REQUEST_FAILED"||code==="NETWORK"||code==="TIMEOUT"||code==="UNCONFIRMED_ACK"||code==="INVALID_RESPONSE"){
        onDraftChange({...draft,pendingAttempt:attempt,uncertain:true})
        setError("O servidor pode ter recebido o pedido. Use Tentar novamente para confirmar sem duplicar.")
      }else{
        onDraftChange({...draft,pendingAttempt:null,uncertain:false})
        setError(reason instanceof Error?reason.message:"Não foi possível confirmar o pedido.")
      }
    }finally{
      lock.current=false
      setBusy(false)
      onBusyChange(false)
    }
  }

  return <section data-food-table-order-composer aria-label="Adicionar pedido à comanda"
    className={active.length===0?"py-6 text-center":"space-y-3"}>
    {error&&<p role="alert" className="rounded-xl border border-destructive/15 bg-destructive/5 px-3 py-2.5 text-[13px] text-destructive">{error}</p>}
    {notice&&<p role="status" data-food-order-success className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 text-[13px] text-emerald-900">
      <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0"/>{notice}
    </p>}
    {missing&&!uncertain&&<div data-food-order-stale role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-950">
      <span>Alguns produtos saíram do cardápio.</span>
      <Button type="button" variant="outline" size="sm" className="h-9 rounded-lg"
        disabled={disabled||busy} onClick={removeMissing}>Remover itens antigos</Button>
    </div>}
    {active.length===0&&!uncertain?<p data-food-empty-products role="status" className="text-[13px] text-muted-foreground">Nenhum produto cadastrado.</p>:
      reviewing?<div data-food-table-order-review className="space-y-4">
        <div className="space-y-1">
          <h3 className="text-[17px] font-semibold tracking-tight">Conferir pedido</h3>
          <p className="text-[12px] text-muted-foreground">Mesa {tableNumber}{guestName?" · "+guestName:""}</p>
        </div>
        <div className="divide-y divide-border/70 rounded-2xl border border-border/70 bg-card px-4">
          {preview.map(item=><div key={item.id} className="flex justify-between gap-3 py-3 text-[13px]">
            <div className="min-w-0">
              <p className="font-medium">{item.quantity}× {item.name}</p>
              {item.note&&<p className="mt-1 break-words text-[12px] text-muted-foreground">{item.note}</p>}
            </div>
            <span className="shrink-0 font-medium tabular-nums">{brl(item.quantity*item.priceCents)}</span>
          </div>)}
        </div>
        <div className="flex items-center justify-between gap-2 text-[14px] font-semibold">
          <span>Total estimado</span><span data-food-order-review-total className="tabular-nums">{brl(reviewedTotal)}</span>
        </div>
        <p className="text-[12px] leading-relaxed text-muted-foreground">Os valores e o estoque serão conferidos no servidor. Após confirmar, o pedido entra na fila de impressão.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" className="min-h-12 rounded-xl" disabled={busy||uncertain}
            onClick={()=>{setError("");setReviewing(false)}}>Corrigir</Button>
          <Button data-food-table-order-confirm type="button" className="min-h-12 rounded-xl"
            disabled={disabled||busy} onClick={()=>void confirm()}>
            {busy?"Enviando...":uncertain?"Tentar novamente":"Confirmar pedido"}
          </Button>
        </div>
      </div>:
      <>
        <div className="space-y-2">
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-3.5 size-4 text-muted-foreground"/>
            <Input ref={searchRef} aria-label="Buscar item do cardápio" value={search}
              onChange={event=>setSearch(event.target.value)} placeholder="Buscar no cardápio"
              className="min-h-12 rounded-xl pl-10 text-base" autoComplete="off"/>
          </div>
          {categoryOptions.length>1&&<div data-food-order-categories aria-label="Filtrar categoria"
            className="-mx-1 flex gap-1.5 overflow-x-auto overscroll-x-contain px-1 pb-1">
            <Button type="button" size="sm" variant={category==="all"?"secondary":"ghost"}
              className="h-9 shrink-0 rounded-full px-3 text-[12px]"
              onClick={()=>setCategory("all")}>Todos</Button>
            {categoryOptions.map(item=><Button key={item.id} type="button" size="sm"
              variant={category===item.id?"secondary":"ghost"} aria-pressed={category===item.id}
              className="h-9 shrink-0 rounded-full px-3 text-[12px]"
              onClick={()=>setCategory(item.id)}>{item.name}</Button>)}
          </div>}
        </div>
        <div data-food-order-products className="space-y-2">
          {visible.length===0&&<p role="status" className="py-6 text-center text-[13px] text-muted-foreground">Nenhum produto encontrado.</p>}
          {groups.map(group=>group.sized?
            <div key={group.key} data-food-pizza-size-group
              className="space-y-3 rounded-2xl border border-border/75 bg-background p-3">
              <div className="min-w-0">
                <p className="break-words text-[13px] font-semibold">{group.label}</p>
                <p className="mt-0.5 text-[12px] text-muted-foreground">Escolha o tamanho</p>
              </div>
              <div role="group" aria-label={"Tamanhos de "+group.label}
                className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {group.products.map(product=><Button key={product.id} type="button"
                  variant={(draft.quantities[product.id]??0)>0?"secondary":"outline"}
                  data-food-pizza-size={product.size??undefined}
                  aria-label={"Adicionar "+group.label+" tamanho "+product.size}
                  disabled={disabled||busy||!available(product)||(draft.quantities[product.id]??0)>=99}
                  className="min-h-14 min-w-0 flex-col gap-0.5 rounded-xl px-1.5 py-2 text-[12px]"
                  onClick={()=>changeQuantity(product,1)}>
                    <span className="font-semibold">{product.size}</span>
                    <span className="text-[10px] font-medium tabular-nums">{brl(product.priceCents)}</span>
                    {(draft.quantities[product.id]??0)>0&&<span className="text-[10px]">×{draft.quantities[product.id]}</span>}
                </Button>)}
              </div>
              {group.products.filter(product=>(draft.quantities[product.id]??0)>0).map(product=>
                <div key={product.id} data-food-order-product={product.id}
                  className="space-y-2 rounded-xl border border-border/60 bg-muted/20 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium">Tamanho {product.size}</span>
                    <div className="flex items-center gap-1.5">
                      <Button type="button" variant="outline" size="icon" className="size-11 rounded-xl"
                        aria-label={"Diminuir "+group.label+" tamanho "+product.size}
                        disabled={disabled||busy}
                        onClick={()=>changeQuantity(product,-1)}>
                        <Minus aria-hidden="true" className="size-4"/>
                      </Button>
                      <span className="min-w-5 text-center text-[13px] font-semibold tabular-nums">{draft.quantities[product.id]}</span>
                      <Button type="button" variant="outline" size="icon" className="size-11 rounded-xl"
                        aria-label={"Adicionar mais "+group.label+" tamanho "+product.size}
                        disabled={disabled||busy||!available(product)||draft.quantities[product.id]>=99}
                        onClick={()=>changeQuantity(product,1)}>
                        <Plus aria-hidden="true" className="size-4"/>
                      </Button>
                    </div>
                  </div>
                  <Input aria-label={"Observação de "+group.label+" tamanho "+product.size}
                    className="min-h-11 rounded-xl text-base" maxLength={160}
                    placeholder="Observação opcional, ex.: sem cebola"
                    disabled={disabled||busy} value={draft.notes[product.id]??""}
                    onChange={event=>updateNote(product.id,event.target.value)}/>
                </div>)}
            </div>:
            group.products.map(product=><div key={product.id} data-food-order-product={product.id}
              className={"rounded-2xl border p-3 transition-colors "+(draft.quantities[product.id]?"border-primary/30 bg-primary/[.035]":"border-border/75 bg-background")}>
              <div className="flex min-w-0 items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-[13px] font-medium">{product.name}</p>
                  <p className="mt-1 text-[12px] text-muted-foreground">{brl(product.priceCents)}
                    {!available(product)&&<span className="ml-1 text-destructive">· Indisponível</span>}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button type="button" variant="outline" size="icon" className="size-11 rounded-xl"
                    aria-label={"Diminuir "+product.name} disabled={disabled||busy||!draft.quantities[product.id]}
                    onClick={()=>changeQuantity(product,-1)}><Minus aria-hidden="true" className="size-4"/></Button>
                  <span aria-label={"Quantidade de "+product.name} className="min-w-5 text-center text-[13px] font-semibold tabular-nums">{draft.quantities[product.id]??0}</span>
                  <Button type="button" variant="outline" size="icon" className="size-11 rounded-xl"
                    aria-label={"Adicionar "+product.name}
                    disabled={disabled||busy||!available(product)||(draft.quantities[product.id]??0)>=99}
                    onClick={()=>changeQuantity(product,1)}><Plus aria-hidden="true" className="size-4"/></Button>
                </div>
              </div>
              {(draft.quantities[product.id]??0)>0&&
                <Input aria-label={"Observação de "+product.name} className="mt-3 min-h-11 rounded-xl text-base"
                  maxLength={160} placeholder="Observação opcional, ex.: sem cebola"
                  disabled={disabled||busy} value={draft.notes[product.id]??""}
                  onChange={event=>updateNote(product.id,event.target.value)}/>}
            </div>))}
        </div>
        {lines.length>0&&<div data-food-order-cart className="space-y-2 rounded-2xl border border-border/70 bg-muted/25 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-semibold">Resumo do pedido</p>
            <Button type="button" variant="ghost" size="sm" className="h-8 rounded-lg px-2 text-[12px] text-muted-foreground"
              disabled={disabled||busy} onClick={clearItems}>
              <Trash2 aria-hidden="true" className="size-3.5"/> Limpar
            </Button>
          </div>
          {lines.map(({product,quantity})=><div key={product.id}
            className="flex min-w-0 justify-between gap-3 text-[12px]">
            <span className="min-w-0 truncate text-muted-foreground">{quantity}× {product.name}</span>
            <span className="shrink-0 tabular-nums">{brl(quantity*product.priceCents)}</span>
          </div>)}
          <div className="flex items-center justify-between border-t border-border/70 pt-2 text-[13px] font-semibold">
            <span>{count} {count===1?"item":"itens"}</span>
            <span data-food-order-subtotal className="tabular-nums">{brl(total)}</span>
          </div>
        </div>}
      </>}
  </section>
})
