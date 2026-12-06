import { FoodCheckHistoryPanel } from "./check-history"
import { FoodEmptyArtwork } from "./food-artwork"
import { formatFoodTableTime } from "./table-clock"
import { OfflineOrderEditor } from "./offline-order-editor"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { CheckCircle2, ClipboardList, Clock3, CloudOff, CloudUpload, Ellipsis, Minus, Plus, RefreshCw, Table2, Wifi, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "@/components/ui/sheet"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { brl, foodClient, type FoodOfflineCommand, type FoodOrderItem, type FoodSnapshot, type FoodTable } from "@/lib/api/food"
import { useFoodEvents } from "@/lib/food/use-food-events"
import { canEditFoodConflict, editFoodConflict, retrySingleFoodOrder, clearFoodWaiterScope, enqueueFoodCommand, offlineFoodSnapshot, pendingFoodCommands, registerFoodOfflineShell, rememberFoodWaiterScope, recoverFoodWaiterScope, resolveFoodConflict, saveFoodSnapshot, sendFoodCommand, synchronizeFoodCommands, type PendingFoodCommand } from "@/lib/food/offline"

type Tab="tables"|"order"|"sync"
type OrderDraft=Extract<FoodOfflineCommand,{kind:"order"}>
type CheckDraft=Extract<FoodOfflineCommand,{kind:"check"}>
type Cart=Record<string,number>
type OrderReview={
  command:OrderDraft; tableNumber:number; guestName:string|null
  lines:{id:string;name:string;quantity:number;priceCents:number;note?:string}[]; total:number
}
type Props={companyId:string;companyName:string;userId:string;offlineOnly?:boolean;onReconnect?:()=>void}
const networkError=(reason:unknown)=>{
  const code=(reason as {code?:string})?.code
  return code==="NETWORK"||code==="TIMEOUT"||code==="UNCONFIRMED_ACK"
}

export function FoodWaiterPanel({companyId,companyName,userId,offlineOnly=false,onReconnect}:Props){
  const [data,setData]=useState<FoodSnapshot|null>(null)
  const [queue,setQueue]=useState<PendingFoodCommand[]>([])
  const [offline,setOffline]=useState(offlineOnly)
  const [tab,setTab]=useState<Tab>("tables")
  const [selectedTableId,setSelectedTableId]=useState("")
  const [guestName,setGuestName]=useState("")
  const [orderSearch,setOrderSearch]=useState("")
  const [orderEntryActive,setOrderEntryActive]=useState(false)
  const [orderWarning,setOrderWarning]=useState("")
  const orderSearchRef=useRef<HTMLInputElement>(null)
  const [opening,setOpening]=useState<FoodTable|null>(null)
  const [notes,setNotes]=useState<Record<string,Record<string,string>>>({})
  const [showHistory,setShowHistory]=useState(false)
  const [editing,setEditing]=useState<PendingFoodCommand|null>(null)
  const [carts,setCarts]=useState<Record<string,Cart>>({})
  const [orderReview,setOrderReview]=useState<OrderReview|null>(null)
  const [discarding,setDiscarding]=useState<PendingFoodCommand|null>(null)
  const [reviewed,setReviewed]=useState(false)
  const operationLock=useRef(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  const [notice,setNotice]=useState("")
  const [clock,setClock]=useState(()=>Date.now())

  const refresh=useCallback(async()=>{
    setError("")
    try {
      try {
        const pending=await pendingFoodCommands(userId,companyId)
        setQueue(pending)
      } catch {
        setQueue([])
        setNotice("O armazenamento offline está indisponível neste navegador. Pedidos online ainda podem funcionar.")
      }
      if(offlineOnly) {
        const cached=await offlineFoodSnapshot(userId,companyId)
        setData(cached?.snapshot??null);setOffline(true)
        return
      }
      try {
        const result=await foodClient.snapshot(companyId)
        setData(result.snapshot);setOffline(false)
        rememberFoodWaiterScope({userId,companyId,companyName,role:"waiter"})
        registerFoodOfflineShell()
        try {await saveFoodSnapshot(userId,companyId,result.snapshot)}
        catch {setNotice("Não foi possível guardar cópia offline neste aparelho. Verifique espaço e permissões do navegador.")}
      } catch(reason) {
        if(!networkError(reason))throw reason
        const cached=await offlineFoodSnapshot(userId,companyId)
        setData(previous=>cached?.snapshot??previous);setOffline(true)
        setNotice(cached?"Modo offline: dados salvos no aparelho. Confirme os conflitos ao sincronizar.":"Sem cópia local do cardápio. Conecte uma vez à internet.")
      }
    } catch(reason) {
      const code=(reason as {code?:string})?.code
      const saved=recoverFoodWaiterScope()
      if(["UNAUTHENTICATED","TENANT_NOT_FOUND","FOOD_FORBIDDEN"].includes(code??"") &&
        saved?.userId===userId && saved.companyId===companyId)clearFoodWaiterScope()
      setError(reason instanceof Error?reason.message:"Não foi possível acessar seus dados.")
      setData(null)
    }
  },[companyId,companyName,userId,offlineOnly])
  useEffect(()=>{void refresh()},[refresh])
  useEffect(()=>{
    if(tab!=="tables")return
    const tick=()=>setClock(Date.now())
    tick()
    const timer=window.setInterval(tick,30000)
    return()=>window.clearInterval(timer)
  },[tab])
  useEffect(()=>{
    const handler=()=>{if(!offlineOnly)void refresh()}
    const markOffline=()=>setOffline(true)
    window.addEventListener("online",handler)
    window.addEventListener("offline",markOffline)
    return()=>{window.removeEventListener("online",handler);window.removeEventListener("offline",markOffline)}
  },[offlineOnly,refresh])
  // Live updates stay off while offline: the local queue owns the truth
  // until the waiter synchronizes manually.
  const liveRefreshTimer=useRef<number|undefined>(undefined)
  useFoodEvents(companyId,{
    enabled:!offline&&!offlineOnly,
    onEvent:()=>{
      window.clearTimeout(liveRefreshTimer.current)
      liveRefreshTimer.current=window.setTimeout(()=>{void refresh()},500)
    },
    onResync:()=>{void refresh()},
  })
  useEffect(()=>()=>window.clearTimeout(liveRefreshTimer.current),[])

  const tables=useMemo(()=>{
    if(!data)return []
    return data.tables.map(table=>{
      const pending=queue.find((item):item is PendingFoodCommand & CheckDraft=>item.kind==="check"&&!item.error&&item.payload.tableId===table.id)
      if(!pending||table.checkId)return table
      return {...table,checkId:pending.payload.checkId,guestName:pending.payload.guestName,openedAt:pending.createdAt}
    })
  },[data,queue])
  const selected=tables.find(table=>table.id===selectedTableId)??null
  const cart=selected?.checkId ? carts[selected.checkId]??{} : {}
  const checkNotes=selected?.checkId ? notes[selected.checkId]??{} : {}
  const activeProducts=data?.products.filter(product=>Boolean(product.active))??[]
  const visibleProducts=activeProducts.filter(product=>product.name.toLocaleLowerCase("pt-BR").includes(orderSearch.trim().toLocaleLowerCase("pt-BR")))
  const lines=activeProducts.filter(product=>Boolean(cart[product.id])).map(product=>({
    ...product,quantity:cart[product.id],note:checkNotes[product.id]?.trim()
  }))
  const total=lines.reduce((sum,item)=>sum+item.priceCents*item.quantity,0)
  const staleProducts=Object.keys(cart).filter(id=>cart[id]>0&&!activeProducts.some(product=>product.id===id))
  const canDraft=offline||Boolean(data?.canWrite)

  // Success means server ACK, or durable local queue commit with explicit
  // "pending" wording. Failed server validation never becomes offline work.
  async function send(command:FoodOfflineCommand){
    const waitingForSameCheck=queue.some(item=>item.payload.checkId===command.payload.checkId)
    if(!offline&&!offlineOnly&&!waitingForSameCheck){
      // A successful server ACK must never be downgraded to "offline pending"
      // because a subsequent snapshot refresh lost connectivity.
      let acknowledged=false
      try{await sendFoodCommand(companyId,command);acknowledged=true}
      catch(reason){if(!networkError(reason))throw reason}
      if(acknowledged){
        await refresh()
        // A refresh can fail independently of the committed command. Keep the
        // real ACK visible, even if an offline/cache notice appeared meanwhile.
        setNotice(command.kind==="check" ? "Comanda aberta no servidor." :
          "Pedido confirmado pelo servidor e colocado na fila da impressora.")
        return true
      }
    }
    await enqueueFoodCommand(userId,companyId,command)
    setNotice("Salvo neste aparelho, ainda NÃO enviado à cozinha. Sincronize quando a conexão voltar.")
    const pending=await pendingFoodCommands(userId,companyId)
    setQueue(pending)
    if(!waitingForSameCheck)setOffline(true)
    return false
  }
  async function openCheck(){
    if(!opening||!canDraft||busy||operationLock.current||guestName.trim().length<2)return
    operationLock.current=true
    setBusy(true);setError("")
    try{
      const payload={idempotencyKey:crypto.randomUUID(),checkId:crypto.randomUUID(),
        tableId:opening.id,guestName:guestName.trim()}
      const acknowledged=await send({kind:"check",payload})
      if(acknowledged){
        // Open the correct order sheet even if the post-commit GET failed.
        const openedAt=Date.now()
        setData(previous=>previous?{...previous,
          tables:previous.tables.map(table=>table.id===payload.tableId?{
            ...table,checkId:payload.checkId,guestName:payload.guestName,openedAt,
          }:table),
        }:previous)
      }
      setSelectedTableId(opening.id);setOpening(null);setGuestName("")
      setOrderEntryActive(true);setTab("order")
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível salvar a comanda.")}
    finally{setBusy(false);operationLock.current=false}
  }
  function reviewOrder(){
    if(!selected?.checkId||!lines.length||busy||!canDraft)return
    if(staleProducts.length||lines.length>30){
      setOrderWarning(staleProducts.length?"Remova os produtos que não estão mais disponíveis.":"O pedido aceita até 30 produtos diferentes.")
      return
    }
    setReviewed(false)
    setOrderReview({
      command:{kind:"order",payload:{idempotencyKey:crypto.randomUUID(),checkId:selected.checkId,
        channel:"table",items:lines.map(item=>({productId:item.id,quantity:item.quantity,...(item.note&&{note:item.note})})),confirmed:true}},
      tableNumber:selected.number,guestName:selected.guestName,lines,total,
    })
  }
  async function sendOrder(){
    if(!orderReview||!reviewed||!canDraft||busy||operationLock.current)return
    operationLock.current=true
    setBusy(true);setError("")
    try{
      await send(orderReview.command)
      setCarts(old=>{
        const next={...old}
        delete next[orderReview.command.payload.checkId]
        return next
      })
      setNotes(old=>{
        const next={...old}
        delete next[orderReview.command.payload.checkId]
        return next
      })
      setOrderReview(null);setReviewed(false);setTab("tables")
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível salvar este pedido.")}
    finally{setBusy(false);operationLock.current=false}
  }
  async function synchronize(){
    if(busy||operationLock.current||offlineOnly||!queue.length)return
    operationLock.current=true
    setBusy(true);setError("")
    try{
      const {completed,conflicts}=await synchronizeFoodCommands(userId,companyId)
      await refresh()
      setNotice(conflicts ? completed+" enviado(s). Revise "+conflicts+" conflito(s) nos pendentes." :
        completed+" comando(s) recebidos pelo servidor. Verifique a fila de impressão.")
    }catch(reason){
      await refresh()
      setError(reason instanceof Error?reason.message:"Não foi possível sincronizar a fila.")
    }finally{setBusy(false);operationLock.current=false}
  }
  async function discardConflict(){
    if(!discarding||busy||operationLock.current)return
    operationLock.current=true
    setBusy(true);setError("")
    try{
      await resolveFoodConflict(userId,companyId,discarding.id)
      setQueue(await pendingFoodCommands(userId,companyId))
      setDiscarding(null)
      setNotice("Rascunho descartado neste aparelho.")
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível descartar o rascunho.")}
    finally{setBusy(false);operationLock.current=false}
  }
  async function saveCorrection(items:FoodOrderItem[]){
    if(!editing||operationLock.current)return
    operationLock.current=true
    setBusy(true);setError("")
    try{
      await editFoodConflict(userId,companyId,editing.id,items)
      setQueue(await pendingFoodCommands(userId,companyId));setEditing(null)
      setNotice("Correção salva. Reenvie o pedido quando estiver conectado.")
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível corrigir o pedido.")}
    finally{setBusy(false);operationLock.current=false}
  }
  async function retryOrder(id:string){
    if(offline||offlineOnly||operationLock.current)return
    operationLock.current=true
    setBusy(true);setError("")
    try{
      await retrySingleFoodOrder(userId,companyId,id)
      await refresh();setNotice("Pedido corrigido e confirmado pelo servidor.")
    }catch(reason){
      await refresh()
      setError(reason instanceof Error?reason.message:"Pedido ainda não confirmado.")
    }finally{setBusy(false);operationLock.current=false}
  }
  function setQty(productId:string,diff:number){
    const checkId=selected?.checkId
    if(!checkId||busy)return
    if(diff>0&&!cart[productId]&&lines.length>=30){
      setOrderWarning("O pedido aceita até 30 produtos diferentes.")
      return
    }
    setOrderWarning("")
    setCarts(old=>{
      const current=old[checkId]??{}
      const quantity=Math.max(0,Math.min(99,(current[productId]??0)+diff))
      const next={...current,[productId]:quantity}
      if(quantity===0)delete next[productId]
      return {...old,[checkId]:next}
    })
  }
  return <main data-planora-food-mobile="waiter" className="mx-auto w-full max-w-5xl space-y-5 px-4 pb-36 pt-6 sm:px-7 md:pb-12 lg:pt-8">
    <div data-food-page-header className="flex items-start justify-between gap-3"><div><p data-food-eyebrow className="text-[11px] font-semibold uppercase tracking-[.13em] text-muted-foreground">Atendimento</p>
      <h1 data-food-title className="mt-1 text-[27px] font-semibold tracking-[-.045em] text-foreground">{tab==="tables"?"Mesas":tab==="order"?"Comanda":"Sincronização"}</h1>
      <p data-food-subtitle className="mt-1 text-sm text-muted-foreground">{companyName}</p></div>
      <Button data-food-refresh variant="outline" size="icon" className="size-9 rounded-xl border-border bg-white shadow-none" onClick={()=>void refresh()} aria-label="Atualizar mesas"><RefreshCw className="size-4"/></Button>
    </div>
    <div data-food-connection={offline ? "offline" : "online"} role="status" className={"flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-[12px] "+(offline?"border-amber-200 bg-amber-50 text-amber-900":"border-border bg-white text-muted-foreground")}>
      <span className="inline-flex items-center gap-2">{offline?<CloudOff className="size-4"/>:<Wifi className="size-4"/>}{offline?"Modo offline · dados locais":"Conectado ao restaurante"}</span>
      <span className="font-semibold">{queue.length} pendente(s)</span>
    </div>
    {offlineOnly&&<p className="rounded-xl border border-amber-200 bg-white p-3 text-xs text-amber-900">O acesso offline permite apenas rascunhos neste aparelho. Para sincronizar, entre novamente na sua conta quando a internet voltar. <Button data-food-text-action variant="link" size="xs" className="h-auto px-1 text-xs font-semibold" type="button" onClick={onReconnect}>Voltar ao login</Button></p>}
    {notice&&<p role="status" className="rounded-xl border bg-white p-3 text-xs text-muted-foreground">{notice}</p>}
    {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {!data?<Card className="rounded-xl border-border/70 bg-white shadow-none"><CardContent className="py-6 text-sm text-muted-foreground">Sem dados locais disponíveis. Abra o Food ao menos uma vez conectado para baixar o cardápio e as mesas.</CardContent></Card>:
    <>
      {!data.canWrite&&!offline&&<p role="alert" className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">A licença Food está inativa. Novos pedidos não serão aceitos pelo servidor.</p>}
      {tab==="tables"&&<div data-food-table-grid data-food-square-tables className="grid min-w-0 grid-cols-3 gap-2 min-[390px]:grid-cols-4 sm:grid-cols-5 sm:gap-2.5 lg:grid-cols-7 xl:grid-cols-9">
        {tables.length===0&&<div className="col-span-2 rounded-xl border border-dashed bg-card"><FoodEmptyArtwork kind="tables" heading="Nenhuma mesa cadastrada" description="A gerência ainda não cadastrou mesas."/></div>}
        {tables.map(table=><Button key={table.id} data-food-table={table.checkId?"occupied":"free"} data-food-table-action={table.checkId?"order":"open"} variant="ghost" type="button"
          aria-label={"Mesa "+table.number+(table.checkId?" ocupada":" livre")}
          disabled={!table.checkId&&!canDraft} onClick={()=>{
            setShowHistory(false);setOrderEntryActive(false);setOrderWarning("")
            setSelectedTableId(table.id)
            if(table.checkId)setTab("order")
            else {setOpening(table);setGuestName("")}
          }}
          className={"relative flex aspect-square h-auto min-h-0 w-full min-w-0 flex-col items-center justify-center gap-0.5 overflow-hidden whitespace-normal rounded-[16px] border-[1.5px] p-1.5 text-center shadow-none transition-colors focus-visible:ring-2 focus-visible:ring-ring sm:p-2 "+
            (table.checkId?"border-red-400 bg-red-200/75 hover:border-red-500 hover:bg-red-200/85":"border-emerald-400 bg-emerald-200/75 hover:border-emerald-500 hover:bg-emerald-200/85")}>
          <span data-food-table-number className="w-full truncate text-center text-[28px] font-extrabold leading-none tracking-[-.06em] text-foreground sm:text-[32px]">{table.number}</span>
          <span data-food-table-check={table.checkId?"occupied":undefined}
            className={"w-full truncate text-center text-[10px] font-semibold sm:text-[11px] "+(table.checkId?"text-red-800":"text-emerald-800")}
            title={table.guestName??(table.checkId?"Comanda aberta":"Livre")}>
            {table.checkId?(table.guestName??"Comanda aberta"):"Livre"}
          </span>
          {table.checkId?
            <span data-food-table-timer aria-label={"Tempo da comanda: "+formatFoodTableTime(table.openedAt,clock)}
              className="mt-0.5 inline-flex w-full items-center justify-center gap-1 text-center text-[10px] font-semibold tabular-nums text-red-900 sm:text-[11px]">
              <Clock3 aria-hidden="true" className="size-3 shrink-0"/>
              <span>{formatFoodTableTime(table.openedAt,clock)}</span>
            </span>:
            <span className="text-[9px] text-emerald-900/80 sm:text-[10px]">Toque para abrir</span>}
        </Button>)}
      </div>}
      {tab==="order"&&<Sheet open onOpenChange={open=>{if(!open&&!busy){setTab("tables");setShowHistory(false)}}}>
        <SheetContent side="bottom" showCloseButton={false} data-food-waiter-order-sheet
          className="h-[min(90dvh,940px)] max-h-[calc(100dvh-12px)] w-full gap-0 overflow-hidden rounded-t-[28px] border-x-0 border-b-0 border-t border-border bg-background p-0 shadow-2xl sm:mx-auto sm:max-w-2xl">
          <div aria-hidden="true" className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-muted-foreground/25"/>
          <SheetHeader className="shrink-0 border-b border-border/70 px-4 pb-3 pt-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <SheetTitle className="truncate text-[21px] font-semibold tracking-tight">
                  {orderEntryActive&&!showHistory?"Adicionar pedido":"Mesa "+(selected?.number??"—")}
                </SheetTitle>
                <SheetDescription className="truncate text-[12px]">{selected?.guestName??"Comanda de atendimento"}</SheetDescription>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" size="icon" variant="outline" aria-label="Ações da comanda do garçom"
                      className="size-11 rounded-xl"><Ellipsis aria-hidden="true" className="size-5"/></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-52">
                    <DropdownMenuItem disabled={!selected?.checkId||offline||offlineOnly} onSelect={()=>setShowHistory(true)}>
                      <ClipboardList aria-hidden="true" className="size-4"/> Consultar pedidos
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={!selected?.checkId||offline||offlineOnly} onSelect={()=>setShowHistory(true)}>
                      Transferir mesa
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled title="Divisão e pagamento são realizados no Caixa">
                      Dividir comanda · Caixa
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={()=>{setTab("tables");setShowHistory(false)}}>Fechar painel</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button type="button" size="icon" variant="ghost" aria-label="Fechar painel da mesa"
                  className="size-11 rounded-xl" onClick={()=>{setTab("tables");setShowHistory(false)}}>
                  <X aria-hidden="true" className="size-5"/>
                </Button>
              </div>
            </div>
          </SheetHeader>
          <div data-food-waiter-order-body className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
            <div className="space-y-3">
              {orderEntryActive&&!showHistory&&<p data-food-waiter-entry-active role="status"
                className="text-[12px] text-muted-foreground">Mesa {selected?.number??"—"} · Escolha os produtos, tamanhos e observações.</p>}
              {orderWarning&&<p role="alert" data-food-waiter-order-warning
                className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-900">{orderWarning}</p>}
              {staleProducts.length>0&&<div role="status" data-food-waiter-stale-products
                className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
                <span className="text-[12px] text-amber-900">Alguns produtos saíram do cardápio.</span>
                <Button type="button" variant="outline" size="sm" disabled={busy}
                  onClick={()=>{
                    const stale=new Set(staleProducts),checkId=selected?.checkId
                    if(!checkId)return
                    setCarts(old=>({...old,[checkId]:Object.fromEntries(Object.entries(old[checkId]??{}).filter(([id])=>!stale.has(id)))}))
                    setNotes(old=>({...old,[checkId]:Object.fromEntries(Object.entries(old[checkId]??{}).filter(([id])=>!stale.has(id)))}))
                    setOrderWarning("")
                  }}>Remover itens antigos</Button>
              </div>}
              {selected?.checkId&&(
                showHistory&&!offline&&!offlineOnly?
                  <FoodCheckHistoryPanel key={selected.checkId} companyId={companyId}
                    checkId={selected.checkId} tables={tables} canMove={Boolean(data.canWrite)&&!busy}
                    onChanged={async tableId=>{await refresh();if(tableId)setSelectedTableId(tableId)}}/>:
                  <>
                    {activeProducts.length===0?<p data-food-empty-products role="status" className="py-6 text-center text-[13px] text-muted-foreground">Nenhum produto cadastrado.</p>:
            <div className="space-y-2">
              <Input ref={orderSearchRef} aria-label="Buscar item do cardápio" className="min-h-11"
                autoComplete="off" value={orderSearch} placeholder="Buscar produto"
                onChange={event=>setOrderSearch(event.target.value)}/>
              <div data-food-group className="space-y-2">
                {visibleProducts.length===0&&<p role="status" className="py-6 text-center text-[13px] text-muted-foreground">Nenhum produto encontrado.</p>}
                {visibleProducts.map(item=><div data-food-row key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-border bg-white p-3">
              <div className="min-w-0"><p className="text-[13px] font-medium">{item.name}</p><p className="mt-1 text-xs text-muted-foreground">{brl(item.priceCents)}</p>{(item.stockAvailable===false||item.stockAvailable===0)&&<p className="mt-1 text-[11px] font-medium text-rose-700">Indisponível no estoque</p>}</div>
              <div className="flex shrink-0 items-center gap-2">
                <Button variant="outline" size="icon" className="size-11 rounded-xl" disabled={!cart[item.id]} aria-label={"Diminuir "+item.name} onClick={()=>setQty(item.id,-1)}><Minus className="size-4"/></Button>
                <span className="min-w-5 text-center text-sm font-semibold">{cart[item.id]??0}</span>
                <Button variant="outline" size="icon" className="size-11 rounded-xl" disabled={!canDraft||item.stockAvailable===false||item.stockAvailable===0} aria-label={"Adicionar "+item.name} onClick={()=>setQty(item.id,1)}><Plus className="size-4"/></Button>
              </div>
              {Boolean(cart[item.id])&&<label className="col-span-2 block space-y-1 text-xs text-muted-foreground">Observação
                <Input aria-label={"Observação de "+item.name} className="min-h-10" maxLength={160}
                  placeholder="Ex.: sem cebola" value={checkNotes[item.id]??""} disabled={!canDraft}
                  onChange={event=>{
                    const value=event.target.value, checkId=selected.checkId
                    if(checkId)setNotes(old=>({...old,[checkId]:{...old[checkId],[item.id]:value}}))
                  }}/>
              </label>}
            </div>)}</div></div>}
                    {lines.length>0&&<p data-food-order-summary className="border-t border-border/60 pt-3 text-right text-[12px] font-medium text-muted-foreground">
                      {lines.reduce((sum,item)=>sum+item.quantity,0)} itens · <span className="font-semibold tabular-nums text-foreground">{brl(total)}</span>
                    </p>}
                  </>
              )}
            </div>
          </div>
          <SheetFooter data-food-waiter-order-footer
            className="shrink-0 flex-row gap-2 border-t border-border bg-background/95 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
            {showHistory&&!offline&&!offlineOnly?<Button type="button" variant="outline" className="min-h-12 w-full rounded-xl" onClick={()=>setShowHistory(false)}>Voltar aos pedidos</Button>:<>
            <Button type="button" className="min-h-12 min-w-0 flex-[1.15] rounded-xl text-[13px] font-semibold shadow-sm"
              onClick={()=>{
                setShowHistory(false);setOrderEntryActive(true);setOrderWarning("")
                requestAnimationFrame(()=>orderSearchRef.current?.focus())
              }}>Adicionar pedido</Button>
            <Button type="button" variant="outline" className="min-h-12 min-w-0 flex-1 rounded-xl text-[12px] font-medium text-muted-foreground hover:text-foreground"
              disabled={!selected?.checkId||!lines.length||lines.length>30||staleProducts.length>0||lines.some(item=>item.stockAvailable===false||item.stockAvailable===0)||busy||!canDraft}
              onClick={reviewOrder}>Finalizar pedido</Button>
            </>}
          </SheetFooter>
        </SheetContent>
      </Sheet>}
      {tab==="sync"&&<div className="space-y-3">
        <Card className="gap-3 border-border shadow-none"><CardContent className="space-y-4">
          <div className="flex items-center gap-3"><CloudUpload className="size-6 text-primary"/><div><p className="font-semibold">Fila local</p><p className="text-xs text-muted-foreground">{queue.length} comando(s) aguardando confirmação do servidor.</p></div></div>
          <Button className="min-h-12 w-full" disabled={!queue.length||busy||offlineOnly} onClick={()=>void synchronize()}>Sincronizar agora</Button>
          {offlineOnly&&<Button variant="outline" className="w-full" onClick={onReconnect}>Voltar ao login</Button>}
          <p className="text-xs leading-relaxed text-muted-foreground">A sincronização é manual. Conflitos pausam só a comanda afetada. Revise os rascunhos antes de tentar de novo.</p>
        </CardContent></Card>
        {queue.map(item=><div key={item.id} className="rounded-2xl border bg-white p-4 text-sm">
          <div className="flex items-center justify-between"><p className="font-semibold">{item.kind==="check"?"Abertura de comanda":"Envio de pedido"}</p><Badge variant={item.error?"destructive":"secondary"}>{item.error?"Em revisão":"Pendente"}</Badge></div>
          <p className="mt-2 text-xs text-muted-foreground">{new Date(item.createdAt).toLocaleString("pt-BR")} · {item.id.slice(0,8)}</p>
          {item.kind==="check"&&<p className="mt-1 text-xs">Mesa {data.tables.find(table=>table.id===item.payload.tableId)?.number??"—"}</p>}
          {item.error&&<div className="mt-2 space-y-2">
            <p className="text-xs text-rose-800">{item.error}</p>
            <div className="flex flex-wrap gap-2">
              {canEditFoodConflict(item)&&<Button size="sm" disabled={busy}
                onClick={()=>{setError("");setEditing(item)}}>Corrigir pedido</Button>}
              <Button size="sm" variant="outline" disabled={busy} onClick={()=>setDiscarding(item)}>Descartar rascunho</Button>
            </div>
          </div>}
          {item.kind==="order"&&item.edited&&<Button size="sm" variant="outline" className="mt-2"
            disabled={busy||offline||offlineOnly} onClick={()=>void retryOrder(item.id)}>Reenviar este pedido</Button>}
        </div>)}
      </div>}
    </>}
    <nav data-food-tabbar aria-label="Navegação do garçom" className="fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-40 mx-auto max-w-lg rounded-[22px] border border-border/70 bg-white/90 p-1.5 shadow-[0_10px_35px_rgba(20,35,25,.10)] backdrop-blur-2xl md:static md:inset-auto md:mx-0 md:mb-4 md:max-w-none md:rounded-xl md:bg-muted/50 md:shadow-none md:backdrop-blur-none">
      <div data-food-tabbar-items className="mx-auto grid max-w-lg grid-cols-3 gap-1">
        {([{id:"tables",label:"Mesas",icon:Table2},{id:"order",label:"Comanda",icon:ClipboardList},{id:"sync",label:"Pendentes",icon:CloudUpload}] as const).map(item=><Button type="button" variant="ghost" size="lg" key={item.id} onClick={()=>setTab(item.id)}
          aria-current={tab===item.id?"page":undefined}
          className={"flex h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-medium shadow-none "+(tab===item.id?"bg-accent text-accent-foreground hover:bg-accent":"text-muted-foreground hover:bg-muted")}>
          <item.icon className="size-5" aria-hidden="true"/>{item.label}{item.id==="sync"&&queue.length>0?<><span className="sr-only">{queue.length} pendentes</span><span className="md:hidden" data-food-tab-count aria-hidden="true">{queue.length>99?"99+":queue.length}</span></>:null}
        </Button>)}
      </div>
    </nav>
    <Sheet open={Boolean(opening)} onOpenChange={open=>{if(!open&&!busy){setOpening(null);setGuestName("")}}}>
      <SheetContent side="bottom" showCloseButton={false} data-food-waiter-open-sheet
        className="h-[min(58dvh,580px)] max-h-[calc(100dvh-24px)] w-full gap-0 overflow-hidden rounded-t-[28px] border-x-0 border-b-0 border-t border-border bg-background p-0 shadow-2xl sm:mx-auto sm:max-w-lg">
        <div aria-hidden="true" className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-muted-foreground/25"/>
        <SheetHeader className="relative shrink-0 px-5 pb-5 pt-5">
          <SheetTitle className="pr-12 text-[23px] font-semibold tracking-tight">Abrir mesa {opening?.number}</SheetTitle>
          <SheetDescription className="text-[13px]">Nome do cliente responsável pela comanda.</SheetDescription>
          <Button type="button" variant="ghost" size="icon" aria-label="Fechar abertura da mesa" className="absolute right-4 top-4 size-11 rounded-full"
            disabled={busy} onClick={()=>{setOpening(null);setGuestName("")}}><X aria-hidden="true" className="size-5"/></Button>
        </SheetHeader>
        <form data-food-waiter-opening-form className="flex min-h-0 flex-1 flex-col px-5 pb-[max(16px,env(safe-area-inset-bottom))]"
          onSubmit={event=>{event.preventDefault();void openCheck()}}>
          <label htmlFor="waiter-table-guest" className="text-[13px] font-semibold">Nome do cliente</label>
          <Input id="waiter-table-guest" className="mt-2 h-12 rounded-xl text-base" autoComplete="off" maxLength={80}
            minLength={2} required value={guestName} placeholder="Ex.: João Silva"
            onChange={event=>setGuestName(event.target.value)}/>
          {error&&<p role="alert" className="mt-3 text-[12px] text-destructive">{error}</p>}
          <p className="mt-3 text-[12px] text-muted-foreground">{offline?"A comanda ficará pendente no aparelho até sincronizar.":"Você será levado direto aos pedidos após abrir."}</p>
          <div className="mt-auto grid grid-cols-2 gap-2 pt-5">
            <Button type="button" variant="outline" className="min-h-12 rounded-xl" disabled={busy}
              onClick={()=>{setOpening(null);setGuestName("")}}>Cancelar</Button>
            <Button type="submit" className="min-h-12 rounded-xl" disabled={busy||!canDraft||guestName.trim().length<2}>
              {busy?"Abrindo...":"Abrir comanda"}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
    {editing?.kind==="order"&&<OfflineOrderEditor key={editing.id} products={activeProducts}
      initial={editing.payload.items} busy={busy} error={error} onClose={()=>setEditing(null)} onSave={items=>void saveCorrection(items)}/>}
    <Dialog open={Boolean(discarding)} onOpenChange={value=>{if(!value&&!busy)setDiscarding(null)}}>
      <DialogContent className="max-w-sm gap-4"><DialogTitle>Descartar rascunho local?</DialogTitle>
        <DialogDescription>{discarding?.kind==="check" ?
          "A abertura em conflito e seus pedidos pendentes serão removidos deste aparelho." :
          "Este pedido em conflito será removido deste aparelho."}</DialogDescription>
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex gap-2"><Button variant="outline" className="flex-1" disabled={busy} onClick={()=>setDiscarding(null)}>Voltar</Button>
          <Button variant="destructive" className="flex-1" disabled={busy} onClick={()=>void discardConflict()}>Descartar</Button></div>
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(orderReview)} onOpenChange={value=>{if(!value&&!busy){setOrderReview(null);setReviewed(false)}}}>
      <DialogContent className="max-w-sm gap-4"><CheckCircle2 className="size-7 text-primary"/><DialogTitle>Conferir antes de enviar</DialogTitle>
        <DialogDescription>Confira a mesa, o nome da pessoa e todos os itens. O pedido não pode ser alterado automaticamente depois de confirmado.</DialogDescription>
        <div className="rounded-xl bg-muted/40 p-3 text-sm">
          <p className="font-semibold">Mesa {orderReview?.tableNumber}{orderReview?.guestName && " · "+orderReview.guestName}</p>
          <div className="mt-3 space-y-1">{orderReview?.lines.map(item=><div key={item.id} className="flex justify-between gap-3 text-xs"><span>{item.quantity}× {item.name}{item.note&&<span className="block break-words text-muted-foreground">{item.note}</span>}</span><span>{brl(item.quantity*item.priceCents)}</span></div>)}</div>
          <p className="mt-3 border-t pt-2 text-right font-semibold">Total {brl(orderReview?.total??0)}</p>
        </div>
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
        <label data-food-check-control className="flex items-start gap-3 text-xs leading-relaxed"><input type="checkbox" checked={reviewed} onChange={event=>setReviewed(event.target.checked)} className="mt-0.5 size-4 accent-primary"/>
          Conferi a mesa, o nome e os itens. Entendo que uma falha de conexão deixa o envio pendente.</label>
        <div className="flex gap-2"><Button variant="outline" className="flex-1" disabled={busy} onClick={()=>setOrderReview(null)}>Corrigir</Button>
          <Button className="flex-1" disabled={!reviewed||!canDraft||busy} onClick={()=>void sendOrder()}>{offline?"Salvar pendente":"Confirmar envio"}</Button></div>
      </DialogContent>
    </Dialog>
  </main>
}
