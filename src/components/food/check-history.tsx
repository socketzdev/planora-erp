import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { brl, foodClient, type FoodCheckHistory, type FoodOrder, type FoodTable } from "@/lib/api/food"

const statusLabel: Record<FoodOrder["status"],string> = {
  confirmed:"Confirmado", preparing:"Em preparo", ready:"Pronto",
  dispatched:"Saiu para entrega", delivered:"Entregue", cancelled:"Cancelado",
}

export function FoodCheckHistoryPanel({companyId,checkId,tables,canMove,onChanged}:{
  companyId:string;checkId:string;tables:FoodTable[];canMove:boolean;onChanged:(tableId?:string)=>Promise<void>
}) {
  const [history,setHistory]=useState<FoodCheckHistory|null>(null)
  const [page,setPage]=useState(1)
  const [revision,setRevision]=useState(0)
  const [destination,setDestination]=useState("")
  const [movingOrder,setMovingOrder]=useState("")
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  const lock=useRef(false)
  useEffect(()=>{
    let live=true
    foodClient.checkHistory(companyId,checkId,page).then(result=>{
      if(live){setHistory(result);setError("")}
    }).catch(reason=>{
      if(live){setHistory(null);setError(reason instanceof Error?reason.message:"Histórico indisponível.")}
    })
    return()=>{live=false}
  },[companyId,checkId,page,revision])
  const options=movingOrder ? tables.filter(table=>table.checkId&&table.checkId!==checkId)
    : tables.filter(table=>!table.checkId)
  async function move(){
    const target=options.find(table=>table.id===destination)
    if(!target||!canMove||lock.current)return
    lock.current=true
    setBusy(true);setError("")
    try{
      if(movingOrder&&target.checkId)await foodClient.moveOrder(companyId,movingOrder,target.checkId)
      else await foodClient.moveCheck(companyId,checkId,target.id)
      await onChanged(movingOrder?undefined:target.id)
      setDestination("");setMovingOrder("");setRevision(value=>value+1)
    }catch(reason){setError(reason instanceof Error?reason.message:"Transferência indisponível.")}
    finally{lock.current=false;setBusy(false)}
  }
  return <section data-food-group aria-label="Histórico da comanda" className="space-y-3 rounded-[18px] border border-[#e7ece8] bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold">Itens confirmados</h3>
      {history&&<span className="text-sm font-medium">{brl(history.totalCents)}</span>}
    </div>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {!history&&!error&&<p role="status" className="text-sm text-muted-foreground">Consultando comanda…</p>}
    {history&&history.orders.length===0&&<p className="text-sm text-muted-foreground">Ainda não há pedidos nesta comanda.</p>}
    {history?.orders.map(order=><article data-food-row key={order.id} className="space-y-2 border-b border-[#edf1ed] pb-3">
      <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span>{statusLabel[order.status]}</span><time>{new Date(order.createdAt).toLocaleString("pt-BR")}</time>
      </div>
      {order.items.map(item=><div key={item.position} className="flex justify-between gap-3 text-sm">
        <div>{item.quantity} × {item.name}{item.note&&<p className="break-words text-xs text-muted-foreground">{item.note}</p>}</div>
        <span>{brl(item.quantity*item.unitPriceCents)}</span>
      </div>)}
      {canMove&&order.status!=="cancelled"&&<Button size="sm" variant="ghost" disabled={busy} onClick={()=>{setMovingOrder(order.id);setDestination("")}}>Transferir pedido</Button>}
    </article>)}
    {history&&(page>1||history.hasMore)&&<div className="flex justify-between gap-2">
      <Button size="sm" variant="outline" disabled={page===1||busy} onClick={()=>setPage(value=>value-1)}>Anterior</Button>
      <Button size="sm" variant="outline" disabled={!history.hasMore||busy} onClick={()=>setPage(value=>value+1)}>Próxima</Button>
    </div>}
    {history&&canMove&&history.check.status==="open"&&<div className="space-y-2">
      <p className="text-xs font-medium">{movingOrder?"Transferir pedido para uma comanda aberta":"Mover a comanda inteira para uma mesa livre"}</p>
      {options.length>0?<div className="flex flex-wrap gap-2">
        <Select value={destination} onValueChange={setDestination} disabled={busy}>
          <SelectTrigger className="min-h-11 flex-1" aria-label="Mesa de destino"><SelectValue placeholder="Mesa de destino"/></SelectTrigger>
          <SelectContent>{options.map(table=><SelectItem key={table.id} value={table.id}>Mesa {table.number}</SelectItem>)}</SelectContent>
        </Select>
        <Button className="min-h-11" disabled={!destination||busy} onClick={()=>void move()}>Transferir</Button>
      </div>:<p className="text-xs text-muted-foreground">Sem mesas disponíveis para esta transferência.</p>}
      {movingOrder&&<Button size="sm" variant="ghost" disabled={busy} onClick={()=>{setMovingOrder("");setDestination("")}}>Voltar para comanda inteira</Button>}
    </div>}
  </section>
}
