import { forwardRef, useImperativeHandle, useRef, useState } from "react"
import { Minus, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { brl, foodClient, type FoodProduct } from "@/lib/api/food"

export type FoodTableOrderActions={review:()=>void;focusSearch:()=>void}

type Props={
  companyId:string
  checkId:string
  products:FoodProduct[]
  disabled:boolean
  onChanged:()=>Promise<void>
}

// Owner/manager quick orders use the same guarded API as the waiter.
/// The server validates role, license, stock, check status, totals, and printer queue.
export const FoodTableOrderComposer=forwardRef<FoodTableOrderActions,Props>(function FoodTableOrderComposer({companyId,checkId,products,disabled,onChanged},ref){
  const [quantities,setQuantities]=useState<Record<string,number>>({})
  const [notes,setNotes]=useState<Record<string,string>>({})
  const [reviewing,setReviewing]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  const [notice,setNotice]=useState("")
  const [search,setSearch]=useState("")
  const lock=useRef(false)
  const searchRef=useRef<HTMLInputElement>(null)
  const active=products.filter(product=>Boolean(product.active))
  const available=(product:FoodProduct)=>product.stockAvailable!==false&&product.stockAvailable!==0
  const lines=active.filter(product=>(quantities[product.id]??0)>0)
    .map(product=>({
      product,quantity:quantities[product.id],note:notes[product.id]?.trim()??"",
    }))
  const total=lines.reduce((sum,line)=>sum+line.quantity*line.product.priceCents,0)
  const visible=active.filter(product=>product.name.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR")))
  useImperativeHandle(ref,()=>({focusSearch(){searchRef.current?.focus()},review(){
    if(disabled||busy)return
    if(lines.length===0){setError("Adicione pelo menos um item antes de finalizar o pedido.");return}
    setError("");setReviewing(true)
  }}),[disabled,busy,lines.length])

  function changeQuantity(product:FoodProduct,delta:number){
    if(busy||reviewing||disabled||(!available(product)&&delta>0))return
    setNotice("");setError("")
    setQuantities(old=>{
      const current=old[product.id]??0
      const numberOfProducts=Object.values(old).filter(q=>q>0).length
      if(delta>0&&current===0&&numberOfProducts>=30)return old
      return {...old,[product.id]:Math.max(0,Math.min(99,current+delta))}
    })
  }

  async function confirm(){
    if(lock.current||busy||disabled||!reviewing||lines.length===0)return
    lock.current=true
    setBusy(true);setError("")
    try{
      await foodClient.order(companyId,{
        channel:"table",checkId,confirmed:true,idempotencyKey:crypto.randomUUID(),
        items:lines.map(({product,quantity,note})=>({
          productId:product.id,quantity,...(note?{note}:{})
        })),
      })
      setQuantities({});setNotes({});setReviewing(false)
      setNotice("Pedido confirmado no servidor e encaminhado à fila de impressão.")
      try{await onChanged()}catch{setNotice("Pedido confirmado. Atualize a tela para ver o histórico mais recente.")}
    }catch(reason){
      setError(reason instanceof Error?reason.message:"Não foi possível confirmar o pedido.")
    }finally{setBusy(false);lock.current=false}
  }

  return <section data-food-table-order-composer aria-label="Adicionar pedido à comanda"
    className={active.length===0?"py-6 text-center":"space-y-3"}>
    {lines.length>0&&<p data-food-order-subtotal className="text-right text-[12px] font-semibold tabular-nums">{brl(total)}</p>}
    {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
    {notice&&<p role="status" className="text-xs text-emerald-800">{notice}</p>}
    {active.length===0?<p data-food-empty-products role="status" className="text-[13px] text-muted-foreground">Nenhum produto cadastrado.</p>:
      reviewing?<div data-food-table-order-review className="space-y-3">
        <p className="text-xs text-muted-foreground">Confira cada item antes de confirmar o envio para a cozinha.</p>
        {lines.map(({product,quantity,note})=><div key={product.id} className="flex justify-between gap-2 text-xs">
          <div>{quantity}× {product.name}{note&&<p className="text-[11px] text-muted-foreground">{note}</p>}</div>
          <span className="shrink-0 tabular-nums">{brl(quantity*product.priceCents)}</span>
        </div>)}
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="min-h-11 flex-1" disabled={busy}
            onClick={()=>setReviewing(false)}>Corrigir</Button>
          <Button data-food-table-order-confirm type="button" className="min-h-11 flex-1"
            disabled={disabled||busy} onClick={()=>void confirm()}>{busy?"Enviando...":"Confirmar pedido"}</Button>
        </div>
      </div>:
      <>
        <Input ref={searchRef} aria-label="Buscar item do cardápio" value={search} onChange={event=>setSearch(event.target.value)}
          placeholder="Buscar no cardápio" className="min-h-11" autoComplete="off"/>
        <div className="max-h-[44svh] space-y-2 overflow-y-auto overscroll-contain pr-1">
          {visible.length===0&&<p role="status" className="py-6 text-center text-[13px] text-muted-foreground">Nenhum produto encontrado.</p>}
          {visible.map(product=><div key={product.id} className="rounded-xl border border-border bg-background p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-medium" title={product.name}>{product.name}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{brl(product.priceCents)}{!available(product)?" · Indisponível":""}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button type="button" variant="outline" size="icon" className="size-11 rounded-lg"
                  aria-label={"Diminuir "+product.name} disabled={disabled||busy||!quantities[product.id]}
                  onClick={()=>changeQuantity(product,-1)}><Minus className="size-3.5"/></Button>
                <span className="min-w-5 text-center text-xs font-semibold tabular-nums">{quantities[product.id]??0}</span>
                <Button type="button" variant="outline" size="icon" className="size-11 rounded-lg"
                  aria-label={"Adicionar "+product.name} disabled={disabled||busy||!available(product)||quantities[product.id]>=99}
                  onClick={()=>changeQuantity(product,1)}><Plus className="size-3.5"/></Button>
              </div>
            </div>
            {(quantities[product.id]??0)>0&&<Input aria-label={"Observação de "+product.name}
              className="mt-2 min-h-10" maxLength={160} placeholder="Observação opcional"
              disabled={disabled||busy} value={notes[product.id]??""}
              onChange={event=>setNotes(old=>({...old,[product.id]:event.target.value}))}/>}
          </div>)}
        </div>
        <Button type="button" className="min-h-11 w-full" disabled={disabled||busy||lines.length===0}
          onClick={()=>{setError("");setReviewing(true)}}>Revisar pedido {lines.length>0?"· "+brl(total):""}</Button>
      </>}
  </section>
})
