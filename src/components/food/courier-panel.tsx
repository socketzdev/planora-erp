import { Input } from "@/components/ui/input"
import { FoodCourierOrderCreator } from "./courier-order-creator"
import { FoodPageHero } from "./food-artwork"
import { useCallback, useEffect, useState } from "react"
import { CheckCircle2, ClipboardList, History, MapPin, PackageCheck, Plus, RefreshCw, Truck } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { brl, foodClient, type FoodDelivery } from "@/lib/api/food"

export function FoodCourierPanel({companyId,companyName}:{companyId:string;companyName:string}){
  const [deliveries,setDeliveries]=useState<FoodDelivery[]>([])
  const [creating,setCreating]=useState(false)
  const [notice,setNotice]=useState("")
  const [canWrite,setCanWrite]=useState(false)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [busy,setBusy]=useState(false)
  const [confirmId,setConfirmId]=useState<string|null>(null)
  const [failedId,setFailedId]=useState<string|null>(null)
  const [failureReason,setFailureReason]=useState("")
  const [failureKey,setFailureKey]=useState("")
  const [confirmationKey,setConfirmationKey]=useState("")
  const [tab,setTab]=useState<"active"|"history">("active")
  const [page,setPage]=useState(1)
  const [hasMore,setHasMore]=useState(false)
  const refresh=useCallback(async()=>{
    setLoading(true)
    try{
      const result=await foodClient.deliveries(companyId,tab,page)
      setDeliveries(result.deliveries)
      setCanWrite(result.canWrite)
      setHasMore(result.hasMore)
      setError("")
    }catch(reason){
      setError(reason instanceof Error?reason.message:"Não foi possível verificar as entregas.")
      setDeliveries([])
      setHasMore(false)
    }finally{setLoading(false)}
  },[companyId,tab,page])
  useEffect(()=>{void refresh()},[refresh])
  const selected=deliveries.find(item=>item.id===confirmId)
  async function confirmDelivery(){
    if(!selected||busy)return
    setBusy(true)
    try{
      await foodClient.completeDelivery(companyId,selected.id,confirmationKey)
      setConfirmId(null)
      await refresh()
    }catch(reason){setError(reason instanceof Error?reason.message:"A entrega não foi confirmada.")}
    finally{setBusy(false)}
  }
  async function reportFailure(){
    if(!failedId||failureReason.trim().length<4||busy)return
    setBusy(true);setError("")
    try{
      await foodClient.failDelivery(companyId,failedId,failureReason.trim(),failureKey)
      setFailedId(null);await refresh()
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível registrar a ocorrência.")}
    finally{setBusy(false)}
  }
  const courierEntries = <>
    {loading?<p role="status" className="text-sm text-muted-foreground">Consultando entregas...</p>:
      deliveries.length===0?<Card className="rounded-xl border-border/70 bg-white shadow-none"><CardContent className="flex flex-col items-center gap-2 py-7 text-center"><Truck className="size-7 text-primary"/><p className="font-medium">Nenhuma entrega nesta lista</p><p className="text-xs text-muted-foreground">Novas entregas aparecerão quando a gerência atribuí-las.</p></CardContent></Card>:
      <div className="space-y-3">{deliveries.map(item=><Card key={item.id} className="gap-4 rounded-xl border-border/70 bg-white py-4 shadow-none">
        <CardContent className="space-y-3 px-5">
          <div data-food-wrap className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-semibold">{item.customerName}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(item.createdAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})} · {brl(item.totalCents)}</p></div>
            <Badge variant={item.status==="dispatched"?"success":"secondary"}>{item.deliveryReturnedAt?"Retornou":item.deliveryFailure?"Retorno pendente":item.status==="dispatched"?"Saiu para entrega":item.status==="delivered"?"Entregue":item.status==="cancelled"?"Cancelada":item.status==="ready"?"Pronto":item.status==="preparing"?"Preparando":"Pendente"}</Badge></div>
          <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/30 p-3.5 text-sm"><MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground"/><span className="break-words">{item.deliveryAddress}</span></div>
          {item.deliveryZone&&<p className="text-xs text-muted-foreground">{item.deliveryZone}
            {item.deliveryEtaAt&&" · Previsão "+new Date(item.deliveryEtaAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}</p>}
          {item.deliveryFailure&&<p className="break-words text-sm text-muted-foreground">{item.deliveryFailure}</p>}
          {item.status==="dispatched"&&!item.deliveryFailure&&<div className="space-y-2"><Button className="min-h-12 w-full" disabled={!canWrite||busy} onClick={()=>{setConfirmId(item.id);setConfirmationKey(crypto.randomUUID())}}><PackageCheck className="size-4"/> Confirmar entrega</Button>
            <Button variant="outline" className="min-h-11 w-full" disabled={!canWrite||busy}
              onClick={()=>{setError("");setFailedId(item.id);setFailureReason("");setFailureKey(crypto.randomUUID())}}>Registrar falha de entrega</Button>
          </div>}
        </CardContent></Card>)}</div>}
    {(page>1||hasMore)&&<nav aria-label="Paginação de entregas" className="flex items-center justify-between gap-2">
      <Button variant="outline" size="sm" disabled={loading||busy||page===1} onClick={()=>setPage(page-1)}>Anterior</Button>
      <span className="text-xs text-muted-foreground">Página {page}</span>
      <Button variant="outline" size="sm" disabled={loading||busy||!hasMore} onClick={()=>setPage(page+1)}>Próxima</Button>
    </nav>}
  </>
  return <main data-planora-food-mobile="courier" className="mx-auto w-full max-w-5xl space-y-5 px-4 pb-32 pt-6 sm:px-7 md:pb-12 lg:pt-8">
    <div data-food-page-header className="flex flex-wrap items-center justify-between gap-3">
      <div><p data-food-eyebrow className="text-[11px] font-semibold uppercase tracking-[.13em] text-muted-foreground">Operação · Entregas</p>
        <h1 data-food-title className="mt-1 text-[27px] font-semibold tracking-[-.045em] text-foreground">Rota do dia</h1>
        <p data-food-subtitle className="mt-1 text-sm text-muted-foreground">{companyName}</p></div>
      <div className="flex items-center gap-2">
        <Button type="button" className="h-10 rounded-xl" onClick={()=>setCreating(true)}><Plus className="size-4"/> Novo pedido</Button>
        <Button data-food-refresh variant="outline" size="icon" className="size-10 rounded-xl border-border bg-white shadow-none" disabled={loading} onClick={()=>void refresh()} aria-label="Atualizar entregas"><RefreshCw className="size-4"/></Button>
      </div>
    </div>
    <FoodPageHero kind="delivery" compact/>
    {notice&&<p role="status" className="rounded-xl border border-border bg-accent/30 px-4 py-3 text-sm text-foreground">{notice}</p>}
    {!canWrite&&!loading&&<p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">As entregas estão temporariamente bloqueadas pela licença. Nada foi marcado como concluído.</p>}
    {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <Tabs value={tab} onValueChange={value=>{setTab(value as "active"|"history");setPage(1)}} className="space-y-4">
      <TabsList data-food-segments aria-label="Lista de entregas" className="hidden h-10 w-full gap-1 rounded-lg bg-muted p-1 md:flex">
        <TabsTrigger value="active" disabled={loading||busy} className="h-8 flex-1 rounded-md text-[13px]">Em andamento</TabsTrigger>
        <TabsTrigger value="history" disabled={loading||busy} className="h-8 flex-1 rounded-md text-[13px]">Histórico</TabsTrigger>
      </TabsList>
      <TabsContent value="active" className="mt-0 space-y-4">
        {tab==="active"&&courierEntries}
      </TabsContent>
      <TabsContent value="history" className="mt-0 space-y-4">
        {tab==="history"&&courierEntries}
      </TabsContent>
    </Tabs>
    <p className="px-1 text-[11px] text-muted-foreground">Pedidos novos são encaminhados para a gerência atribuir. O painel não rastreia sua localização.</p>
    <nav data-food-courier-tabbar aria-label="Navegação do entregador" className="fixed inset-x-3 bottom-[max(10px,env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-[22px] border border-border/70 bg-background/90 p-1.5 shadow-[0_12px_36px_rgb(20_35_25_/_0.1)] backdrop-blur-2xl md:hidden">
      <div className="grid grid-cols-3 gap-1">
        {([{id:"active",label:"Entregas",icon:ClipboardList},{id:"history",label:"Histórico",icon:History}] as const).map(item=><Button key={item.id} type="button" variant="ghost" aria-current={tab===item.id?"page":undefined} onClick={()=>{setTab(item.id);setPage(1)}}
          className={"flex h-14 flex-col gap-1 rounded-xl text-[11px] "+(tab===item.id?"bg-accent text-accent-foreground":"text-muted-foreground")}><item.icon className="size-5"/>{item.label}</Button>)}
        <Button type="button" variant="ghost" onClick={()=>setCreating(true)} className="flex h-14 flex-col gap-1 rounded-xl text-[11px] text-primary"><Plus className="size-5"/> Novo</Button>
      </div>
    </nav>
    <FoodCourierOrderCreator companyId={companyId} open={creating} onOpenChange={setCreating} onCreated={()=>{setNotice("Pedido enviado ao restaurante. A gerência fará a atribuição e o despacho.");setTab("active");setPage(1);void refresh()}}/>
    <Dialog open={Boolean(failedId)} onOpenChange={open=>{if(!open&&!busy)setFailedId(null)}}>
      <DialogContent className="max-w-sm">
        <DialogTitle>Entrega não realizada?</DialogTitle>
        <DialogDescription>Informe a ocorrência e devolva o pedido. O restaurante confirma o retorno.</DialogDescription>
        <Input aria-label="Motivo da falha" maxLength={160} value={failureReason}
          onChange={event=>{setFailureReason(event.target.value);setFailureKey(crypto.randomUUID())}}/>
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button disabled={busy||failureReason.trim().length<4} onClick={()=>void reportFailure()}>Registrar falha</Button>
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(selected)} onOpenChange={value=>{if(!value&&!busy)setConfirmId(null)}}>
      <DialogContent className="max-w-sm gap-4 p-6">
        <CheckCircle2 className="size-7 text-primary"/>
        <DialogTitle className="text-lg">Entrega realizada?</DialogTitle>
        <DialogDescription>Confirme apenas depois de entregar o pedido a {selected?.customerName}. Esta ação registra seu usuário, a entrega e o horário.</DialogDescription>
        <div className="grid grid-cols-2 gap-2"><Button variant="outline" disabled={busy} onClick={()=>setConfirmId(null)}>Voltar</Button><Button disabled={busy} onClick={()=>void confirmDelivery()}>Sim, entregue</Button></div>
      </DialogContent>
    </Dialog>
  </main>
}
