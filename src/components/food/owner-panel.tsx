import { FoodCheckHistoryPanel } from "./check-history"
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties } from "react"
import { AlertCircle, Armchair, ArrowRight, ClipboardList, Clock3, Ellipsis, Printer, RefreshCw, Settings2, UtensilsCrossed, X, ArrowLeft, ArrowRightLeft, Split } from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "@/components/ui/sheet"
import { Input } from "@/components/ui/input"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { brl, foodClient, type FoodEvent, type FoodSnapshot, type FoodOrder, type FoodTable, type FoodCashAccount, type FoodClosePreview } from "@/lib/api/food"
import { TeamManagement } from "@/components/tenant/team-management"
import type { TenantCompany } from "@/lib/api/tenants"
import { FoodOwnerCatalog, FoodTableSetup } from "./owner-setup"
import { FoodOwnerOrders } from "./owner-orders"
import { FoodOwnerPrint } from "./owner-print"
import { FoodKdsPanel } from "./kds-panel"
import { useFoodEvents } from "@/lib/food/use-food-events"
import { FoodOwnerNavigation, foodOwnerTabLabel, type FoodOwnerTab } from "./owner-navigation"
import { FoodEmptyArtwork } from "./food-artwork"
import { formatFoodTableTime } from "./table-clock"
import { FoodTableOrderComposer, emptyFoodTableOrderDraft, type FoodTableOrderActions, type FoodTableOrderDraft } from "./table-order-composer"
import { FoodSplitDialog } from "./check-split"

const FoodCashierPanel=lazy(()=>import("./cashier-panel").then(m=>({default:m.FoodCashierPanel})))
const FoodOwnerInventory=lazy(()=>import("./owner-inventory").then(m=>({default:m.FoodOwnerInventory})))
const FoodOwnerReports=lazy(()=>import("./owner-reports").then(m=>({default:m.FoodOwnerReports})))
const FoodOwnerInsights=lazy(()=>import("./owner-insights").then(m=>({default:m.FoodOwnerInsights})))
function elapsed(start:number,now:number){
  const minutes=Math.max(0,Math.floor((now-start)/60000))
  return minutes<60?minutes+" min":Math.floor(minutes/60)+"h "+String(minutes%60).padStart(2,"0")+"min"
}

const orderLabel:Record<FoodOrder["status"],string>={
  confirmed:"Confirmado",preparing:"Preparando",ready:"Pronto",
  dispatched:"Em entrega",delivered:"Entregue",cancelled:"Cancelado",
}

type Props={
  companyId:string;companyName:string;role:"owner"|"manager";userId:string;userEmail:string
  companies:TenantCompany[];onSelect:(id:string)=>void;onAccount:()=>void;onLogout:()=>Promise<void>
}
export function FoodOwnerPanel({companyId,companyName,role,userId,userEmail,companies,onSelect,onAccount,onLogout}:Props){
  const [tab,setTab]=useState<FoodOwnerTab>("overview")
  const [ordersPage,setOrdersPage]=useState(1)
  const [data,setData]=useState<FoodSnapshot|null>(null)
  const [logs,setLogs]=useState<FoodEvent[]>([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [busy,setBusy]=useState(false)
  const [viewing,setViewing]=useState<string|null>(null)
  const [showOrderComposer,setShowOrderComposer]=useState(false)
  const [orderDrafts,setOrderDrafts]=useState<Record<string,FoodTableOrderDraft>>({})
  const [orderReviewing,setOrderReviewing]=useState(false)
  const [orderSending,setOrderSending]=useState(false)
  const [orderRevision,setOrderRevision]=useState(0)
  const [sheetView,setSheetView]=useState<"orders"|"history"|"transfer">("orders")
  const [transferTo,setTransferTo]=useState("")
  const [transferConfirm,setTransferConfirm]=useState(false)
  const [splitAccount,setSplitAccount]=useState<FoodCashAccount|null>(null)
  const [sheetError,setSheetError]=useState("")
  const [sheetTableNumber,setSheetTableNumber]=useState<number|null>(null)
  const orderActions=useRef<FoodTableOrderActions>(null)
  const orderSheetBody=useRef<HTMLDivElement>(null)
  const reviewOnOpen=useRef(false)
  const transferLock=useRef(false)
  const [opening,setOpening]=useState<FoodTable|null>(null)
  const [guestName,setGuestName]=useState("")
  const [openingError,setOpeningError]=useState("")
  const openLock=useRef(false)
  const [closing,setClosing]=useState<string|null>(null)
  const [closingError,setClosingError]=useState("")
  const [closePreview,setClosePreview]=useState<FoodClosePreview|null>(null)
  const [closePreviewError,setClosePreviewError]=useState("")
  const [closePreviewLoading,setClosePreviewLoading]=useState(false)
  const [closePreviewRevision,setClosePreviewRevision]=useState(0)
  const closeAttempt=useRef<{checkId:string;key:string}|null>(null)
  const [clock,setClock]=useState(()=>Date.now())
  // Ignore responses from superseded refreshes, including after a company/page switch.
  const refreshRequestId=useRef(0)
  // Live updates refresh the snapshot, debounced so a burst of order events
  // does not retrigger a fetch per event.
  const liveRefreshTimer=useRef<number|undefined>(undefined)

  const refresh=useCallback(async()=>{
    const requestId=++refreshRequestId.current
    setLoading(true)
    try{
      const response=await foodClient.snapshot(companyId,ordersPage)
      if(requestId!==refreshRequestId.current)return
      setData(response.snapshot);setError("")
    }catch(reason){
      if(requestId!==refreshRequestId.current)return
      const code=(reason as {code?:string})?.code
      // Keep the last snapshot visible on transient network failures; never
      // retain it after access is revoked or the tenant becomes unavailable.
      if(!["NETWORK","TIMEOUT","INVALID_RESPONSE"].includes(code??""))setData(null)
      setError(reason instanceof Error?reason.message:"Não foi possível consultar o restaurante.")
    }finally{
      if(requestId===refreshRequestId.current)setLoading(false)
    }
  },[companyId,ordersPage])
  useEffect(()=>{
    // Capture the ref object inside the effect for a stable cleanup reference.
    const requestRef=refreshRequestId
    void refresh()
    return()=>{requestRef.current++}
  },[refresh])
  const scheduleLiveRefresh=useCallback(()=>{
    window.clearTimeout(liveRefreshTimer.current)
    liveRefreshTimer.current=window.setTimeout(()=>{void refresh()},500)
  },[refresh])
  const live=useFoodEvents(companyId,{
    onEvent:()=>scheduleLiveRefresh(),
    onResync:()=>{void refresh()},
  })
  useEffect(()=>()=>window.clearTimeout(liveRefreshTimer.current),[])
  useEffect(()=>{setOrderDrafts({});setOrderReviewing(false)},[companyId])
  useEffect(()=>{
    if(!closing)return
    let active=true
    // Never use an older preview (or another table) to authorize closing.
    foodClient.closePreview(companyId,closing).then(({preview})=>{
      if(active){setClosePreview(preview);setClosePreviewError("")}
    }).catch(reason=>{
      if(active){
        setClosePreview(null)
        setClosePreviewError(reason instanceof Error?reason.message:"Não foi possível conferir o saldo.")
      }
    }).finally(()=>{if(active)setClosePreviewLoading(false)})
    return()=>{active=false}
  },[companyId,closing,closePreviewRevision])
  useEffect(()=>{
    if(showOrderComposer){
      orderSheetBody.current?.scrollTo({top:0})
      if(reviewOnOpen.current){
        reviewOnOpen.current=false
        orderActions.current?.review()
      }
    }else{
      reviewOnOpen.current=false
      setOrderReviewing(false)
    }
  },[showOrderComposer])
  useEffect(()=>{
    const id=window.setInterval(()=>setClock(Date.now()),30000)
    return()=>window.clearInterval(id)
  },[])
  useEffect(()=>{
    if(tab!=="logs")return
    let live=true
    foodClient.logs(companyId).then(result=>{if(live)setLogs(result.events)})
      .catch(reason=>{if(live)setError(reason instanceof Error?reason.message:"Falha no histórico.")})
    return()=>{live=false}
  },[companyId,tab,data?.orders.length])

  const disabled=!data?.canWrite||busy||orderSending
  function showAddOrder(){
    if(busy||orderSending)return
    if(!data?.canWrite){
      setSheetError("Não foi possível liberar novos pedidos. Verifique se o plano Food está ativo e se sua conta tem permissão para registrar pedidos.")
      return
    }
    if(!viewing){
      setSheetError("Esta mesa não possui uma comanda aberta. Abra a mesa antes de adicionar um pedido.")
      return
    }
    setSheetError("")
    setOrderReviewing(false)
    setShowOrderComposer(true)
    orderSheetBody.current?.scrollTo({top:0})
  }
  function finalizeCurrentOrder(){
    if(!viewing||busy||orderSending||!data?.canWrite){showAddOrder();return}
    const draft=orderDrafts[viewing]
    // "Finalizar" must lead to review of an existing draft, not silently
    // duplicate "Adicionar". Without items, open the catalog first.
    reviewOnOpen.current=Boolean(draft?.uncertain||Object.values(draft?.quantities??{}).some(q=>q>0))
    showAddOrder()
  }
  async function openTableCheck(){
    const name=guestName.trim()
    if(!opening||disabled||openLock.current||name.length<2)return
    openLock.current=true
    setBusy(true);setOpeningError("")
    try{
      const result=await foodClient.check(companyId,{
        idempotencyKey:crypto.randomUUID(),
        checkId:crypto.randomUUID(),
        tableId:opening.id,
        guestName:name,
      })
      setSheetTableNumber(opening.number)
      setOpening(null);setGuestName("")
      setSheetView("orders");setShowOrderComposer(true);setSheetError("")
      setViewing(result.check.id)
      void refresh()
    }catch(reason){
      setOpeningError(reason instanceof Error?reason.message:"Não foi possível abrir esta comanda.")
    }finally{
      setBusy(false)
      openLock.current=false
    }
  }
  async function startSplit(){
    if(!viewing||disabled)return
    setBusy(true);setSheetError("")
    try{
      const {register}=await foodClient.register(companyId)
      const account=register.checks.find(item=>item.targetType==="check"&&item.targetId===viewing)
      if(!account||account.totalCents<=0)throw new Error("Adicione pedidos antes de dividir esta conta.")
      if(account.paidCents>0)throw new Error("Esta comanda já recebeu pagamento. Confira a divisão no caixa.")
      setViewing(null);setSplitAccount(account)
    }catch(reason){
      setSheetError(reason instanceof Error?reason.message:"Não foi possível consultar esta conta.")
    }finally{setBusy(false)}
  }
  async function transferCheck(){
    if(!viewing||!transferTo||disabled||transferLock.current)return
    const table=data?.tables.find(item=>item.id===transferTo&&!item.checkId)
    if(!table){setSheetError("Selecione uma mesa livre.");return}
    transferLock.current=true;setBusy(true);setSheetError("")
    try{
      await foodClient.moveCheck(companyId,viewing,transferTo)
      setSheetTableNumber(table.number)
      setTransferTo("");setTransferConfirm(false);setSheetView("orders")
      await refresh()
    }catch(reason){
      setSheetError(reason instanceof Error?reason.message:"Não foi possível transferir a comanda.")
      setTransferConfirm(false)
    }finally{transferLock.current=false;setBusy(false)}
  }
  function prepareClose(checkId:string|null){
    if(!checkId)return
    setClosePreview(null);setClosePreviewError("");setClosePreviewLoading(true)
    setClosingError("");closeAttempt.current=null;setClosing(checkId)
  }
  async function closeCheck(){
    if(!closing||busy||closePreviewLoading||closePreview?.checkId!==closing||!closePreview.canClose)return
    const closedId=closing
    const key=closeAttempt.current?.checkId===closedId?closeAttempt.current.key:crypto.randomUUID()
    closeAttempt.current={checkId:closedId,key}
    setBusy(true);setClosingError("")
    try{
      await foodClient.closeCheck(companyId,closedId,key)
      closeAttempt.current=null
      setOrderDrafts(old=>{const next={...old};delete next[closedId];return next})
      setClosing(null)
      await refresh()
    }catch(reason){
      setClosingError(reason instanceof Error?reason.message:"Não foi possível encerrar a comanda.")
      setClosePreview(null);setClosePreviewLoading(true);setClosePreviewRevision(rev=>rev+1)
      void refresh()
    }finally{setBusy(false)}
  }

  const activeTable=data?.tables.find(table=>table.checkId===viewing)
  const closingTable=data?.tables.find(table=>table.checkId===closing)
  const closeStatus=closePreview?.checkId===closing?closePreview:null
  const freeTables=data?.tables.filter(table=>!table.checkId)??[]

  const metrics=data?[
    {title:"Pedidos em 24h",value:data.summary.ordersToday,icon:ClipboardList},
    {title:"Mesas ocupadas",value:data.summary.occupiedTables,icon:Armchair},
    {title:"Comandas abertas",value:data.summary.openChecks,icon:Clock3},
    {title:"Impressões pendentes",value:data.summary.pendingPrints??0,icon:Printer},
  ]:[]

  return <SidebarProvider defaultOpen className="min-h-svh bg-sidebar" style={{"--sidebar-width":"16rem","--sidebar-width-icon":"3.25rem"} as CSSProperties}>
    <FoodOwnerNavigation tab={tab} onChange={next=>{setTab(next);if(next==="overview")setOrdersPage(1)}}
      companyName={companyName} email={userEmail} onAccount={onAccount} onLogout={onLogout}/>
    <SidebarInset className="min-w-0 bg-background md:border md:border-border/70">
      <header data-food-topbar className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border/70 bg-background/95 px-4 backdrop-blur-sm sm:px-6 lg:px-7">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground md:hidden">
            <UtensilsCrossed aria-hidden="true" className="size-4"/>
          </span>
          <span className="truncate text-[13px] font-semibold md:hidden">Planora Food</span>
          <SidebarTrigger className="-ml-1 hidden size-8 text-muted-foreground md:inline-flex" aria-label="Alternar menu"/>
          <Separator orientation="vertical" className="mx-1 hidden h-4 md:block"/>
          <span className="hidden text-[12px] text-muted-foreground md:inline">Área de trabalho</span>
        </div>
        <div data-food-topbar-actions className="flex shrink-0 items-center gap-2">
          {companies.length>1&&<Select value={companyId} onValueChange={onSelect}>
            <SelectTrigger aria-label="Trocar restaurante" className="h-9 max-w-[125px] border-border bg-background text-xs sm:max-w-[190px]">
              <SelectValue/>
            </SelectTrigger>
            <SelectContent>{companies.map(company=><SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>)}</SelectContent>
          </Select>}
          <Button variant="ghost" size="sm" onClick={onAccount} aria-label="Minha conta" title="Minha conta"
            className="flex size-9 rounded-full p-0 md:hidden">
            <Avatar className="size-8"><AvatarFallback className="bg-muted text-[11px] text-foreground">{userEmail.slice(0,2).toUpperCase()}</AvatarFallback></Avatar>
           </Button>
           <SidebarTrigger aria-label="Abrir menu" title="Abrir menu" className="size-10 rounded-xl border border-border/70 bg-background text-foreground md:hidden"/>
        </div>
      </header>
    <div data-food-page="owner" className="@container/food-overview mx-auto w-full max-w-[1440px] px-4 pb-28 pt-5 sm:px-6 md:pb-12 lg:px-7 lg:pt-7">
    <div data-food-page-header data-food-owner-header={tab} className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 data-food-title className="text-[25px] font-semibold tracking-[-.035em] text-foreground sm:text-[28px]">{foodOwnerTabLabel(tab)}</h1>
      </div>
      <Button data-food-refresh variant="outline" size="sm" className="h-9 rounded-lg border-border/80 bg-background text-[12px] shadow-none"
        aria-label="Atualizar" disabled={loading} onClick={()=>void refresh()}>
        <RefreshCw aria-hidden="true" className={"size-3.5 "+(loading?"animate-spin":"")}/>
        <span>Atualizar</span>
      </Button>
      <span role="status" aria-label={live.status==="live"?"Atualizações ao vivo ativas":"Reconectando atualizações ao vivo"}
        className={"hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium sm:inline-flex "+
          (live.status==="live"?"border-emerald-200 bg-emerald-50 text-emerald-800":"border-amber-200 bg-amber-50 text-amber-800")}>
        <span className={"size-1.5 rounded-full "+(live.status==="live"?"bg-emerald-500":"animate-pulse bg-amber-500")}/>
        {live.status==="live"?"Ao vivo":"Reconectando…"}
      </span>
    </div>
    {error&&<div role="alert" className="mb-5 flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-red-800">
      <AlertCircle className="mt-0.5 size-4 shrink-0"/><span className="flex-1">{error}</span>
      <Button variant="outline" size="xs" className="border-red-200 bg-white" onClick={()=>void refresh()}>Tentar novamente</Button>
    </div>}
    {!loading&&data&&!data.canWrite&&<p role="alert" className="mb-5 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[12px] text-amber-900">
      Licença Food: {data.licenseStatus}. Consulta liberada, mas operações de escrita bloqueadas pelo servidor.
    </p>}

    <section aria-live="polite" className="min-w-0 space-y-5">
        {loading&&!data?<div role="status" className="space-y-5" aria-label="Carregando operação Food">
          <div className="grid gap-3 @min-[340px]/food-overview:grid-cols-2 @min-[850px]/food-overview:grid-cols-4">{[0,1,2,3].map(i=><Skeleton key={i} className="h-28 rounded-2xl"/>)}</div>
          <Skeleton className="h-52 rounded-2xl"/>
        </div>:!data?<Card className="rounded-2xl border-dashed bg-white py-10 shadow-none">
          <CardContent className="space-y-3 text-center">
            <FoodEmptyArtwork kind="overview" heading="Não foi possível carregar os dados" description="Confira a conexão e tente novamente."/>
            <Button variant="outline" size="sm" onClick={()=>void refresh()}>Tentar novamente</Button>
          </CardContent>
        </Card>:<>
          {tab==="overview"&&<>
            <div data-food-metrics className="grid min-w-0 gap-3 @min-[340px]/food-overview:grid-cols-2 @min-[850px]/food-overview:grid-cols-4">
              {metrics.map(metric=><Card key={metric.title} className="min-w-0 gap-0 rounded-2xl border-border/80 bg-card py-0 shadow-none transition-colors hover:border-primary/25">
                <CardHeader className="flex flex-row items-start justify-between gap-2 px-4 pb-0 pt-4 sm:px-5 sm:pt-5">
                  <CardTitle className="min-w-0 pt-1 text-[11px] font-medium leading-snug text-muted-foreground sm:text-[12px]">{metric.title}</CardTitle>
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent/60 text-primary">
                    <metric.icon aria-hidden="true" className="size-4"/>
                  </span>
                </CardHeader>
                <CardContent className="px-4 pb-4 pt-1 sm:px-5 sm:pb-5">
                  <p className="text-[27px] font-semibold leading-none tracking-tight tabular-nums text-foreground sm:text-[30px]">{metric.value}</p>
                </CardContent>
              </Card>)}
            </div>

            <Suspense fallback={<Skeleton className="h-72 w-full rounded-2xl"/>}>
              <FoodOwnerInsights companyId={companyId}/>
            </Suspense>

            <div data-food-overview-layout className="grid min-w-0 items-start gap-4 @min-[800px]/food-overview:grid-cols-[minmax(0,1.55fr)_minmax(280px,.85fr)]">
              <Card className="min-w-0 gap-0 overflow-hidden rounded-2xl border-border/80 bg-card py-0 shadow-none">
                <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-border px-5 py-4">
                  <CardTitle className="text-[14px] font-semibold">Pedidos recentes</CardTitle>
                  <Button variant="outline" size="sm" onClick={()=>setTab("orders")} className="h-8 rounded-lg text-xs shadow-none">
                    Ver todos <ArrowRight aria-hidden="true" className="size-3.5"/>
                  </Button>
                </CardHeader>
                <CardContent className="px-0 py-0">
                  {data.orders.length===0?<FoodEmptyArtwork kind="orders" heading="Nenhum pedido registrado" description="Os próximos pedidos aparecerão aqui."/>:
                  <>
                    <div className="divide-y divide-border/60 sm:hidden">
                      {data.orders.slice(0,5).map(order=><div key={order.id} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium">{order.channel==="table"?"Mesa "+(order.tableNumber??"?"):order.channel==="counter"?"Balcão":(order.customerName||"Entrega")}</p>
                          <p className="mt-1 text-[11px] text-muted-foreground">{new Date(order.createdAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-xs font-semibold tabular-nums">{brl(order.totalCents)}</p>
                          <Badge variant={order.status==="cancelled"?"destructive":order.status==="delivered"?"success":"secondary"} className="mt-1 text-[10px]">{orderLabel[order.status]}</Badge>
                        </div>
                      </div>)}
                    </div>
                    <Table className="hidden sm:table">
                    <TableHeader><TableRow className="bg-muted/35 hover:bg-muted/35">
                      <TableHead className="pl-5">Pedido</TableHead>
                      <TableHead className="hidden sm:table-cell">Horário</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                      <TableHead className="pr-5 text-right">Status</TableHead>
                    </TableRow></TableHeader>
                    <TableBody>{data.orders.slice(0,5).map(order=><TableRow key={order.id} className="hover:bg-muted/40">
                      <TableCell className="max-w-36 pl-5">
                        <p className="truncate text-[13px] font-medium">{order.channel==="table"?"Mesa "+(order.tableNumber??"?"):order.channel==="counter"?"Balcão":(order.customerName||"Entrega")}</p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">{order.channel==="table"?"Comanda":order.channel==="counter"?"Balcão":"Delivery"}</p>
                      </TableCell>
                      <TableCell className="hidden text-xs text-muted-foreground sm:table-cell">
                        {new Date(order.createdAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right text-[12px] font-medium tabular-nums">{brl(order.totalCents)}</TableCell>
                      <TableCell className="pr-5 text-right">
                        <Badge variant={order.status==="cancelled"?"destructive":order.status==="delivered"?"success":"secondary"} className="text-[10px]">
                          {orderLabel[order.status]}
                        </Badge>
                      </TableCell>
                    </TableRow>)}</TableBody>
                    </Table>
                  </>}
                </CardContent>
              </Card>

              <div className="min-w-0 space-y-4">
                <Card className="gap-0 rounded-2xl border-border/80 bg-card py-0 shadow-none">
                  <CardHeader className="flex flex-row items-center justify-between gap-2 px-5 pb-2 pt-5">
                    <CardTitle className="text-[14px] font-semibold">Ocupação das mesas</CardTitle>
                    <Badge variant="outline" className="tabular-nums">{data.summary.occupiedTables}/{data.summary.totalTables}</Badge>
                  </CardHeader>
                  <CardContent className="space-y-3 px-5 pb-5">
                    <Progress value={data.summary.totalTables>0?Math.round(100*data.summary.occupiedTables/data.summary.totalTables):0} aria-label="Porcentagem de mesas ocupadas"/>
                    {data.tables.filter(table=>Boolean(table.checkId)).length===0?
                      <div className="flex items-center gap-3 py-2"><img src="/illustrations/food/tables.svg" alt="" width={82} height={70} loading="lazy" className="h-[60px] w-[82px] shrink-0 object-contain"/><p className="text-xs text-muted-foreground">{data.summary.totalTables===0?"Nenhuma mesa cadastrada ainda.":"Nenhuma mesa ocupada no momento."}</p></div>:
                      <div className="divide-y divide-border/70">
                        {data.tables.filter(table=>Boolean(table.checkId)).slice(0,4).map(table=>
                          <div key={table.id} className="flex items-center justify-between gap-3 py-2.5">
                            <div className="min-w-0">
                              <p className="text-[13px] font-medium">Mesa {table.number}</p>
                              <p className="max-w-40 truncate text-[11px] text-muted-foreground">{table.guestName??"Em atendimento"}</p>
                            </div>
                            <span className="flex shrink-0 items-center gap-1 text-[11px] tabular-nums text-muted-foreground">
                              <Clock3 aria-hidden="true" className="size-3.5"/>
                              {table.openedAt?elapsed(table.openedAt,clock):"Aberta"}
                            </span>
                          </div>)}
                      </div>}
                    <Button size="sm" variant="outline" onClick={()=>setTab("tables")} className="h-9 w-full rounded-lg text-xs shadow-none">
                      {data.summary.totalTables===0?"Cadastrar mesas":"Gerenciar mesas"}
                    </Button>
                  </CardContent>
                </Card>
                <Card data-food-quick-actions className="gap-3 rounded-2xl border-border/80 bg-card p-4 shadow-none">
                  <CardTitle className="text-[13px] font-semibold">Ações rápidas</CardTitle>
                  <div className="grid grid-cols-3 gap-2">
                    {([{id:"orders",label:"Pedidos",icon:ClipboardList},{id:"tables",label:"Mesas",icon:Armchair},{id:"cashier",label:"Caixa",icon:Clock3}] as const).map(item=>
                      <Button key={item.id} size="sm" variant="outline" onClick={()=>setTab(item.id)}
                        className="h-13 min-w-0 flex-col gap-1 rounded-xl border-border/70 bg-muted/30 px-1 text-[11px] shadow-none hover:border-primary/25 hover:bg-accent/50">
                        <item.icon aria-hidden="true" className="size-4 text-muted-foreground"/>{item.label}
                      </Button>)}
                  </div>
                </Card>
              </div>
            </div>
          </>}
          {tab==="tables"&&<>
            <FoodTableSetup companyId={companyId} disabled={disabled} onChanged={refresh}/>
            <div data-food-table-grid data-food-square-tables className="grid min-w-0 grid-cols-3 gap-2 min-[390px]:grid-cols-4 sm:grid-cols-5 sm:gap-2.5 lg:grid-cols-7 xl:grid-cols-9">
              {data.tables.map(table=><div key={table.id} data-food-table={table.checkId?"occupied":"free"}
                className={"relative flex aspect-square min-w-0 flex-col overflow-hidden rounded-[16px] border-[1.5px] p-1.5 text-center transition-colors sm:p-2 "+
                  (table.checkId?"border-red-400 bg-red-200/75 hover:border-red-500":"border-emerald-400 bg-emerald-200/75 hover:border-emerald-500")}>
                {table.checkId&&<DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="ghost" size="icon-xs" aria-label={"Menu da mesa "+table.number}
                      className="absolute right-0.5 top-0.5 z-10 size-8 rounded-lg text-red-800/75 hover:bg-red-50/80">
                      <Ellipsis aria-hidden="true" className="size-5"/>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" sideOffset={6} className="min-w-44">
                    <DropdownMenuItem onSelect={()=>{setSheetTableNumber(table.number);setSheetView("orders");setShowOrderComposer(false);setSheetError("");setViewing(table.checkId)}}>Ver comanda</DropdownMenuItem>
                    <DropdownMenuItem disabled={disabled} onSelect={()=>prepareClose(table.checkId)} className="text-destructive">
                      Fechar Mesa
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>}
                <Button type="button" variant="ghost"
                  data-food-table-action={table.checkId?"view":"open"}
                  disabled={!table.checkId&&disabled}
                  onClick={()=>{
                    if(table.checkId){setSheetTableNumber(table.number);setSheetView("orders");setShowOrderComposer(false);setSheetError("");setViewing(table.checkId)}
                    else {setOpening(table);setGuestName("");setOpeningError("")}
                  }}
                  aria-label={table.checkId?"Abrir comanda da mesa "+table.number:"Abrir mesa "+table.number}
                  className="flex h-full min-h-0 w-full min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 py-1 text-center hover:bg-transparent focus-visible:ring-2 focus-visible:ring-ring">
                  <span data-food-table-number className="w-full truncate text-center text-[28px] font-extrabold leading-none tracking-[-.06em] text-foreground sm:text-[32px]">{table.number}</span>
                  {table.checkId?<>
                    <span data-food-table-check className="w-full truncate text-center text-[10px] font-semibold text-red-800 sm:text-[11px]" title={table.guestName??"Comanda aberta"}>
                      {table.guestName??"Comanda aberta"}
                    </span>
                    <span data-food-table-timer aria-label={"Tempo da comanda: "+formatFoodTableTime(table.openedAt,clock)}
                      className="mt-0.5 inline-flex w-full items-center justify-center gap-1 text-center text-[10px] font-semibold tabular-nums text-red-900 sm:text-[11px]">
                      <Clock3 aria-hidden="true" className="size-3 shrink-0"/>
                      <span>{formatFoodTableTime(table.openedAt,clock)}</span>
                    </span>
                  </>:<>
                    <span className="text-[10px] font-semibold text-emerald-800 sm:text-[11px]">Livre</span>
                    <span className="text-[9px] text-emerald-900/80 sm:text-[10px]">Disponível</span>
                  </>}
                </Button>
              </div>)}
            </div>
            {data.tables.length===0&&<Card className="rounded-2xl border-dashed bg-white shadow-none"><CardContent className="p-2"><FoodEmptyArtwork kind="tables" heading="Nenhuma mesa cadastrada" description="Cadastre as mesas para iniciar o atendimento."/></CardContent></Card>}
          </>}
          {tab==="catalog"&&<FoodOwnerCatalog companyId={companyId} data={data} disabled={disabled} onChanged={refresh}/>}
          {tab==="inventory"&&<Suspense fallback={<Skeleton className="h-64 rounded-2xl"/>}><FoodOwnerInventory companyId={companyId} products={data.products} disabled={disabled} onChanged={refresh}/></Suspense>}
          {tab==="orders"&&<FoodOwnerOrders companyId={companyId} data={data} disabled={disabled} loading={loading} onPageChange={setOrdersPage} onChanged={refresh}/>}
          {tab==="kitchen"&&<FoodKdsPanel companyId={companyId} disabled={disabled} onChanged={refresh}/>}
          {tab==="print"&&<FoodOwnerPrint companyId={companyId} data={data} disabled={disabled} onChanged={refresh}/>}
          {tab==="cashier"&&<Suspense fallback={<Skeleton className="h-64 rounded-2xl"/>}><FoodCashierPanel companyId={companyId} companyName={companyName} role={role}/></Suspense>}
          {tab==="reports"&&<Suspense fallback={<Skeleton className="h-64 rounded-2xl"/>}><FoodOwnerReports companyId={companyId}/></Suspense>}
          {tab==="team"&&<Card data-food-team-card className="gap-0 rounded-[22px] border-border/70 bg-white py-0 shadow-none"><CardContent className="p-4 sm:p-6">
            <TeamManagement companyId={companyId} scope="tenant" actorRole={role} currentUserId={userId} onChanged={()=>void refresh()}/>
          </CardContent></Card>}
          {tab==="logs"&&<Card className="gap-0 rounded-[22px] border-border/70 bg-white py-0 shadow-none">
            <CardHeader className="px-6 pb-4 pt-6"><CardTitle className="flex items-center gap-2 text-[15px]"><Settings2 className="size-4 text-primary"/> Histórico auditável</CardTitle></CardHeader>
            <CardContent className="px-6 pb-6">{logs.length===0?<FoodEmptyArtwork kind="logs" heading="Nenhum evento registrado" description="As ações auditáveis aparecerão aqui."/>:
              <div data-food-group className="divide-y divide-border">
                {logs.map(item=><div className="flex flex-wrap justify-between gap-3 py-3.5 text-[12px]" key={item.id} data-food-row>
                  <div><p className="font-medium text-foreground">{item.event}</p><p className="mt-1 text-muted-foreground">{item.actorEmail}</p></div>
                  <time className="text-[11px] text-muted-foreground">{new Date(item.createdAt).toLocaleString("pt-BR")}</time>
                </div>)}
              </div>}
            </CardContent>
          </Card>}
        </>}
    </section>

    <Sheet open={Boolean(opening)} onOpenChange={value=>{
      if(!value&&!busy){setOpening(null);setGuestName("");setOpeningError("")}
    }}>
      <SheetContent side="bottom" showCloseButton={false} data-food-table-open-sheet
        className="h-[min(58dvh,580px)] max-h-[calc(100dvh-24px)] w-full gap-0 overflow-hidden rounded-t-[28px] border-x-0 border-b-0 border-t border-border bg-background p-0 shadow-2xl sm:mx-auto sm:max-w-lg sm:rounded-t-[28px]">
        <div aria-hidden="true" className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-muted-foreground/25"/>
        <SheetHeader className="relative shrink-0 px-5 pb-5 pt-5">
          <SheetTitle className="pr-12 text-[23px] font-semibold tracking-tight">Mesa {opening?.number}</SheetTitle>
          <SheetDescription className="text-[13px] leading-relaxed">
            Adicione o nome do cliente para abrir a comanda.
          </SheetDescription>
          <Button type="button" size="icon" variant="ghost" aria-label="Fechar cadastro da mesa"
            className="absolute right-4 top-4 size-11 rounded-full" disabled={busy}
            onClick={()=>{setOpening(null);setGuestName("");setOpeningError("")}}>
            <X aria-hidden="true" className="size-5"/>
          </Button>
        </SheetHeader>
        <form data-food-table-opening-form className="flex min-h-0 flex-1 flex-col px-5 pb-[max(16px,env(safe-area-inset-bottom))]"
          onSubmit={event=>{event.preventDefault();void openTableCheck()}}>
          <label htmlFor="food-table-guest-name" className="space-y-2 text-[13px] font-semibold">
            Nome do cliente
          </label>
          <Input id="food-table-guest-name" autoComplete="off" enterKeyHint="done"
            maxLength={80} minLength={2} value={guestName} required
            className="mt-2 h-12 rounded-xl text-base" placeholder="Ex.: João Silva"
            onChange={event=>setGuestName(event.target.value)}/>
          <p className="mt-3 text-[12px] text-muted-foreground">Depois de abrir, você vai direto para os pedidos desta mesa.</p>
          {openingError&&<p role="alert" className="mt-3 text-[12px] text-destructive">{openingError}</p>}
          <div className="mt-auto grid grid-cols-2 gap-2 pt-5">
            <Button type="button" variant="outline" className="min-h-12 rounded-xl" disabled={busy}
              onClick={()=>{setOpening(null);setGuestName("");setOpeningError("")}}>Cancelar</Button>
            <Button type="submit" className="min-h-12 rounded-xl" disabled={disabled||guestName.trim().length<2}>
              {busy?"Abrindo...":"Abrir comanda"}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>

    <Sheet open={Boolean(viewing)} onOpenChange={value=>{
      if(!value&&!busy&&!orderSending){setViewing(null);setShowOrderComposer(false);setOrderReviewing(false);setSheetView("orders");setTransferConfirm(false);setSheetError("")}
    }}>
      <SheetContent side="bottom" showCloseButton={false} data-food-table-order-sheet
        className="h-[min(90dvh,940px)] max-h-[calc(100dvh-12px)] w-full gap-0 overflow-hidden rounded-t-[28px] border-x-0 border-b-0 border-t border-border bg-background p-0 shadow-2xl sm:mx-auto sm:max-w-2xl">
        <div aria-hidden="true" className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-muted-foreground/25"/>
        <SheetHeader className="shrink-0 border-b border-border/70 px-4 pb-3 pt-3 sm:px-6">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              {sheetView==="orders"&&showOrderComposer&&
                <Button data-food-add-order-back type="button" variant="ghost" size="icon"
                  aria-label="Voltar à comanda" className="size-11 shrink-0 rounded-xl"
                  disabled={orderSending}
                  onClick={()=>{setShowOrderComposer(false);setOrderReviewing(false);setSheetError("")}}>
                  <ArrowLeft aria-hidden="true" className="size-5"/>
                </Button>}
              <div className="min-w-0">
                <SheetTitle className="truncate text-[21px] font-semibold tracking-tight">
                  {sheetView==="orders"&&showOrderComposer?"Adicionar pedido":"Mesa "+(activeTable?.number??sheetTableNumber??"—")}
                </SheetTitle>
                <SheetDescription className="mt-0.5 truncate text-[12px]">
                  {sheetView==="orders"&&showOrderComposer?"Mesa "+(activeTable?.number??sheetTableNumber??"—")+" · ":""}
                  {activeTable?.guestName??"Comanda aberta"}
                  {activeTable?.openedAt!=null&&!showOrderComposer?" · "+formatFoodTableTime(activeTable.openedAt,clock):""}
                </SheetDescription>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" size="icon" aria-label="Ações da comanda"
                    className="size-11 rounded-xl"><Ellipsis aria-hidden="true" className="size-5"/></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" side="bottom" className="min-w-52">
                  <DropdownMenuItem disabled={disabled} onSelect={()=>{setSheetView("transfer");setTransferConfirm(false);setTransferTo("");setSheetError("")}}>
                    <ArrowRightLeft aria-hidden="true" className="size-4"/> Transferir mesa
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={disabled||busy} onSelect={()=>void startSplit()}>
                    <Split aria-hidden="true" className="size-4"/> Dividir comanda
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={orderSending} onSelect={()=>{setSheetView("history");setSheetError("")}}>
                    <ClipboardList aria-hidden="true" className="size-4"/> Consultar pedidos
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={orderSending} onSelect={()=>{setViewing(null);setShowOrderComposer(false);setSheetView("orders")}}>
                    <X aria-hidden="true" className="size-4"/> Fechar painel
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={disabled} className="text-destructive"
                    onSelect={()=>{prepareClose(viewing);setViewing(null);setShowOrderComposer(false)}}>
                    Fechar Mesa
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button type="button" variant="ghost" size="icon" aria-label="Fechar painel da comanda"
                className="size-11 rounded-xl" disabled={orderSending} onClick={()=>{setViewing(null);setShowOrderComposer(false);setSheetView("orders")}}>
                <X aria-hidden="true" className="size-5"/>
              </Button>
            </div>
          </div>
        </SheetHeader>
        <div data-food-table-sheet-body ref={orderSheetBody} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
          {sheetError&&<p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-[12px] text-destructive">{sheetError}</p>}
          {viewing&&data&&sheetView==="orders"&&<>
            {showOrderComposer?
              <FoodTableOrderComposer ref={orderActions} key={companyId+":"+viewing}
                companyId={companyId} checkId={viewing}
                tableNumber={activeTable?.number??sheetTableNumber??0}
                guestName={activeTable?.guestName??null}
                products={data.products} categories={data.categories}
                draft={orderDrafts[viewing]??emptyFoodTableOrderDraft()}
                onDraftChange={next=>setOrderDrafts(old=>({...old,[viewing]:next}))}
                onReviewChange={setOrderReviewing} onBusyChange={setOrderSending}
                disabled={disabled} onChanged={async()=>{
                  setOrderRevision(old=>old+1)
                  await refresh()
                }}/>:
              <p data-food-empty-order-hint className="py-6 text-center text-[13px] text-muted-foreground">
                {data.products.some(product=>Boolean(product.active))
                  ?"Adicione itens pelo botão abaixo."
                  :"Nenhum produto cadastrado."}
              </p>}
          </>}
          {viewing&&data&&sheetView==="history"&&<FoodCheckHistoryPanel
            key={viewing+":"+orderRevision} companyId={companyId} checkId={viewing}
            tables={data.tables} canMove={!disabled} onChanged={refresh}/>}
          {viewing&&data&&sheetView==="transfer"&&<section data-food-table-transfer className="space-y-4 rounded-2xl border border-border bg-card p-4">
            <div className="space-y-1">
              <h3 className="text-[16px] font-semibold">Transferir mesa</h3>
              <p className="text-[12px] text-muted-foreground">A comanda inteira, com todos os pedidos, vai para uma mesa livre.</p>
            </div>
            {freeTables.length>0?<Select value={transferTo} onValueChange={value=>{setTransferTo(value);setTransferConfirm(false)}} disabled={busy}>
              <SelectTrigger aria-label="Mesa livre de destino" className="min-h-12 w-full rounded-xl">
                <SelectValue placeholder="Escolha uma mesa livre"/>
              </SelectTrigger>
              <SelectContent>
                {freeTables.map(table=><SelectItem key={table.id} value={table.id}>Mesa {table.number}</SelectItem>)}
              </SelectContent>
            </Select>:<p className="text-sm text-muted-foreground">Não há mesas livres para transferir.</p>}
            {transferConfirm?<div data-food-table-transfer-confirm className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
              <p className="text-[13px] font-medium text-amber-950">
                Confirmar transferência para a mesa {freeTables.find(table=>table.id===transferTo)?.number??"—"}?
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" className="min-h-11" disabled={busy}
                  onClick={()=>setTransferConfirm(false)}>Voltar</Button>
                <Button type="button" className="min-h-11" disabled={disabled} onClick={()=>void transferCheck()}>
                  {busy?"Transferindo...":"Confirmar transferência"}
                </Button>
              </div>
            </div>:<Button type="button" disabled={!transferTo||disabled} className="min-h-11 w-full"
              onClick={()=>setTransferConfirm(true)}>Continuar</Button>}
          </section>}
        </div>
        {!(sheetView==="orders"&&showOrderComposer&&orderReviewing)&&<SheetFooter data-food-table-sheet-footer
          className="shrink-0 flex-row gap-2 border-t border-border/70 bg-background/95 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:px-6">
          {sheetView==="orders"?(showOrderComposer?
            <Button data-food-order-review-trigger type="button" className="min-h-12 w-full rounded-xl text-[13px] font-semibold"
              disabled={disabled} onClick={()=>orderActions.current?.review()}>Revisar pedido</Button>:
            <>
              <Button data-food-add-order-open type="button"
                className="min-h-12 min-w-0 flex-[1.15] rounded-xl px-2 text-[13px] font-semibold shadow-sm"
                disabled={busy||orderSending} onClick={showAddOrder}>Adicionar pedido</Button>
              <Button type="button" variant="outline"
                className="min-h-12 min-w-0 flex-1 rounded-xl px-2 text-[12px] font-medium text-muted-foreground hover:text-foreground"
                disabled={busy||orderSending} onClick={finalizeCurrentOrder}>Finalizar pedido</Button>
            </>):<Button type="button" variant="outline" className="min-h-12 w-full rounded-xl"
            onClick={()=>{setSheetView("orders");setTransferConfirm(false);setSheetError("")}}>
            <ArrowLeft aria-hidden="true" className="size-4"/> Voltar à comanda
          </Button>}
        </SheetFooter>}
      </SheetContent>
    </Sheet>

    {splitAccount&&<FoodSplitDialog key={splitAccount.targetId} companyId={companyId} account={splitAccount}
      onClose={()=>{const id=splitAccount.targetId;setSplitAccount(null);setSheetView("orders");setViewing(id)}}
      onChanged={async()=>{setOrderRevision(old=>old+1);await refresh()}}/>}
    <Sheet open={Boolean(closing)} onOpenChange={value=>{
      if(!value&&!busy){setClosing(null);setClosingError("");setClosePreview(null);closeAttempt.current=null}
    }}>
      <SheetContent side="bottom" showCloseButton={false} data-food-table-close-sheet
        className="max-h-[calc(100dvh-12px)] w-full gap-0 overflow-y-auto overscroll-contain rounded-t-[28px] border-x-0 border-b-0 border-t border-border bg-background p-0 shadow-2xl sm:mx-auto sm:max-w-lg">
        <div aria-hidden="true" className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-muted-foreground/25"/>
        <SheetHeader className="space-y-2 px-5 pb-3 pt-5 sm:px-6">
          <SheetTitle className="pr-8 text-[22px] font-semibold tracking-tight">Fechar Mesa {closingTable?.number??""}?</SheetTitle>
          <SheetDescription className="text-[13px] leading-relaxed">
            {closingTable?.guestName&&<span className="mb-1 block font-medium text-foreground">{closingTable.guestName}</span>}
            Confira os pedidos e pagamentos antes de liberar a mesa. Não é possível fechar uma comanda com saldo pendente.
          </SheetDescription>
        </SheetHeader>
        <div className="space-y-4 px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 sm:px-6">
          {closeStatus?<div data-food-close-preview className="space-y-3 rounded-2xl border border-border/70 bg-muted/25 p-4">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div><p className="text-[11px] text-muted-foreground">Pedidos</p><p className="mt-1 text-[14px] font-semibold tabular-nums">{brl(closeStatus.totalCents)}</p></div>
              <div><p className="text-[11px] text-muted-foreground">Recebido</p><p className="mt-1 text-[14px] font-semibold tabular-nums">{brl(closeStatus.paidCents)}</p></div>
              <div><p className="text-[11px] text-muted-foreground">Saldo</p><p className="mt-1 text-[14px] font-semibold tabular-nums">{brl(closeStatus.remainingCents)}</p></div>
            </div>
            <p role="status" className="text-[12px] text-muted-foreground">
              {closeStatus.status!=="open"?"Esta comanda já foi encerrada no servidor.":
               closeStatus.pendingOrders>0?closeStatus.pendingOrders+" pedido(s) ainda não estão prontos.":
               closeStatus.remainingCents!==0?"Confira e registre o saldo no Caixa antes de fechar.":
               "Pronta para fechamento. Nenhum pedido pendente e saldo quitado."}
            </p>
          </div>:<p role="status" className="text-[12px] text-muted-foreground">
            {closePreviewError||"Conferindo pedidos e pagamentos registrados…"}
          </p>}
          <p className="text-[12px] text-muted-foreground">Não emite nota fiscal nem confirma pagamentos automaticamente.</p>
          {closingError&&<p role="alert" className="rounded-xl bg-destructive/5 p-3 text-[13px] text-destructive">{closingError}</p>}
          {closePreviewError&&<Button type="button" variant="outline" className="min-h-11 w-full"
            onClick={()=>{setClosePreviewError("");setClosePreviewLoading(true);setClosePreviewRevision(rev=>rev+1)}}>
            Consultar novamente
          </Button>}
          {closeStatus?.status==="open"&&!closeStatus.canClose&&<Button type="button" variant="outline" className="min-h-11 w-full"
            onClick={()=>{
              setClosing(null);setTab(closeStatus.pendingOrders>0?"orders":"cashier")
            }}>{closeStatus.pendingOrders>0?"Ver pedidos em andamento":"Abrir Caixa"}</Button>}
          <div className="grid grid-cols-2 gap-3">
            <Button type="button" variant="outline" className="min-h-12 rounded-xl" disabled={busy}
              onClick={()=>{setClosing(null);setClosingError("");setClosePreview(null);closeAttempt.current=null}}>Cancelar</Button>
            <Button type="button" className="min-h-12 rounded-xl" disabled={busy||!closeStatus?.canClose||closePreviewLoading}
              onClick={()=>void closeCheck()}>{busy?"Fechando...":"Fechar Mesa"}</Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
    </div>
    </SidebarInset>
  </SidebarProvider>
}
