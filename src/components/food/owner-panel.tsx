import { FoodCheckHistoryPanel } from "./check-history"
import { lazy, Suspense, useCallback, useEffect, useState } from "react"
import { AlertCircle, RefreshCw, Settings2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { foodClient, type FoodEvent, type FoodSnapshot } from "@/lib/api/food"
import { TeamManagement } from "@/components/tenant/team-management"
import { AuthApiError } from "@/lib/auth-client"
import { FoodOwnerCatalog, FoodTableSetup } from "./owner-setup"
import { FoodOwnerOrders } from "./owner-orders"
import { FoodOwnerPrint } from "./owner-print"
import { FoodOwnerNavigation, foodOwnerTabLabel, type FoodOwnerTab } from "./owner-navigation"
const FoodCashierPanel=lazy(()=>import("./cashier-panel").then(m=>({default:m.FoodCashierPanel})))
const FoodOwnerInventory=lazy(()=>import("./owner-inventory").then(m=>({default:m.FoodOwnerInventory})))
const FoodOwnerReports=lazy(()=>import("./owner-reports").then(m=>({default:m.FoodOwnerReports})))

function foodOwnerLoadError(reason:unknown):string {
  if(reason instanceof AuthApiError){
    if(reason.code==="NOT_FOUND" || (reason.status===404 && reason.code==="REQUEST_FAILED"))
      return "A API ainda não reconhece a rota Food. Reinicie o backend com npm run dev:api e atualize a página. Em produção, publique também a API Node.js."
    if(reason.code==="NETWORK")
      return "A API do Planora Food está inacessível. Confira se npm run dev:api está rodando na porta 8787."
    if(reason.code==="INVALID_RESPONSE")
      return "A API respondeu com conteúdo inesperado. Confira o proxy de /api e a versão do backend."
  }
  return reason instanceof Error?reason.message:"Não foi possível consultar o restaurante."
}
function elapsed(start:number,now:number){
  const minutes=Math.max(0,Math.floor((now-start)/60000))
  return minutes<60?minutes+" min":Math.floor(minutes/60)+"h "+String(minutes%60).padStart(2,"0")+"min"
}
export function FoodOwnerPanel({companyId,companyName,role,userId,adminMode=false,adminCanWrite=true}:{companyId:string;companyName:string;role:"owner"|"manager";userId:string;adminMode?:boolean;adminCanWrite?:boolean}){
  const [tab,setTab]=useState<FoodOwnerTab>("overview")
  const [ordersPage,setOrdersPage]=useState(1)
  const [data,setData]=useState<FoodSnapshot|null>(null)
  const [logs,setLogs]=useState<FoodEvent[]>([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [busy,setBusy]=useState(false)
  const [viewing,setViewing]=useState<string|null>(null)
  const [closing,setClosing]=useState<string|null>(null)
  const [clock,setClock]=useState(()=>Date.now())

  const refresh=useCallback(async()=>{
    setLoading(true)
    try{
      const response=await foodClient.snapshot(companyId,ordersPage)
      setData(response.snapshot);setError("")
    }catch(reason){
      setData(null);setError(foodOwnerLoadError(reason))
    }finally{setLoading(false)}
  },[companyId,ordersPage])
  useEffect(()=>{void refresh()},[refresh])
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

  const disabled=!data?.canWrite||busy||(adminMode&&!adminCanWrite)
  async function closeCheck(){
    if(!closing)return
    setBusy(true)
    try{await foodClient.closeCheck(companyId,closing);setClosing(null);await refresh()}
    catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível encerrar a comanda.")}
    finally{setBusy(false)}
  }
  return <main data-food-page="owner" className="mx-auto max-w-7xl px-4 pb-14 pt-6 sm:px-6">
    <div data-food-page-header data-food-owner-header={tab} className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div><p data-food-eyebrow className="text-xs font-medium text-[#29915b]">OPERAÇÃO DO RESTAURANTE</p><h1 data-food-title className="mt-1 text-2xl font-semibold tracking-tight"><span className="hidden md:inline">{companyName}</span><span className="md:hidden">{foodOwnerTabLabel(tab)}</span></h1>
        <p data-food-subtitle className="mt-1 text-sm text-muted-foreground"><span className="md:hidden">{companyName}</span><span className="hidden md:inline">{adminMode?"Painel do proprietário · acesso autorizado do Superadmin":role==="owner"?"Painel do proprietário":"Painel de gerência"} · dados reais do restaurante</span></p></div>
      <Button data-food-refresh variant="outline" size="sm" aria-label="Atualizar" disabled={loading} onClick={()=>void refresh()}><RefreshCw className="size-4"/><span className="hidden md:inline">Atualizar</span></Button>
    </div>
    {error&&<div role="alert" className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"><AlertCircle className="size-4"/>{error}</div>}
    {adminMode&&<p role="status" className="mb-4 rounded-xl border border-[#dcece0] bg-[#f6fbf7] px-4 py-2.5 text-xs text-[#286847]">Acesso administrativo à operação real desta empresa. As ações são registradas com a sua conta, não com a do proprietário.{!adminCanWrite?" Seu cargo permite apenas consultas.":""}</p>}
    {!loading&&data&&!data.canWrite&&<p role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
      Licença Food: {data.licenseStatus}. Consulta liberada, mas operações de escrita bloqueadas pelo servidor.
    </p>}
    <div className="grid gap-6 md:grid-cols-[190px_minmax(0,1fr)]">
      <FoodOwnerNavigation tab={tab} onChange={setTab}/>
      <section aria-live="polite" className="min-w-0 space-y-5">
        {loading&&!data?<p role="status" className="py-12 text-center text-sm text-muted-foreground">Carregando operação Food...</p>:!data?<p className="text-sm text-muted-foreground">Não foi possível carregar os dados. Tente atualizar.</p>:<>
          {tab==="overview"&&<>
            <div data-food-metrics className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                ["Mesas livres",data.summary.totalTables-data.summary.occupiedTables],
                ["Mesas ocupadas",data.summary.occupiedTables],
                ["Comandas abertas",data.summary.openChecks],
                ["Impressões pendentes",data.summary.pendingPrints??0],
              ].map(([title,value])=><Card key={title} className="gap-1 rounded-2xl border-[#e7ebe8] py-5 shadow-none"><CardContent><p className="text-xs text-muted-foreground">{title}</p><p className="mt-3 text-3xl font-semibold tracking-tight">{value}</p></CardContent></Card>)}
            </div>
            <Card className="gap-4 border-[#e7ebe8] shadow-none"><CardHeader><CardTitle className="text-sm">Operação de hoje</CardTitle></CardHeader><CardContent>
              <div className="flex items-center justify-between gap-4"><p className="text-sm text-muted-foreground">Pedidos registrados nas últimas 24 horas</p><span className="text-lg font-semibold">{data.summary.ordersToday}</span></div>
              <p className="mt-4 text-xs text-muted-foreground">Consulte no Caixa os recebimentos registrados pela equipe.</p>
            </CardContent></Card>
          </>}
          {tab==="tables"&&<>
            <FoodTableSetup companyId={companyId} disabled={disabled} onChanged={refresh}/>
            <div data-food-table-grid className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.tables.map(table=><Card key={table.id} data-food-table={table.checkId ? "occupied" : "free"} className={"gap-1 rounded-[20px] border py-4 shadow-none "+(table.checkId?"border-red-200 bg-red-50/35":"border-emerald-200 bg-[#f8fefa]")}>
                <CardContent className="space-y-2 px-4">
                  <div className="flex justify-between gap-3"><p className="text-lg font-semibold">Mesa {table.number}</p><Badge variant={table.checkId?"destructive":"success"}>{table.checkId?"Ocupada":"Livre"}</Badge></div>
                  <p className="min-h-5 text-sm">{table.guestName??"Aguardando atendimento"}</p>
                  <p className="text-xs text-muted-foreground">{table.openedAt?elapsed(table.openedAt,clock):"Sem tempo de ocupação"}</p>
                  {table.checkId&&<div className="mt-2 grid gap-2">
                    <Button size="sm" variant="outline" onClick={()=>setViewing(table.checkId)}>Ver comanda</Button>
                    <Button size="sm" variant="outline" disabled={disabled} onClick={()=>setClosing(table.checkId)}>Encerrar atendimento</Button>
                  </div>}
                </CardContent>
              </Card>)}
            </div>
            {data.tables.length===0&&<p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhuma mesa cadastrada.</p>}
          </>}
          {tab==="catalog"&&<FoodOwnerCatalog companyId={companyId} data={data} disabled={disabled} onChanged={refresh}/>}
          {tab==="inventory"&&<Suspense fallback={<p role="status" className="p-4 text-sm text-muted-foreground">Carregando estoque...</p>}><FoodOwnerInventory companyId={companyId} products={data.products} disabled={disabled} onChanged={refresh}/></Suspense>}
          {tab==="orders"&&<FoodOwnerOrders companyId={companyId} data={data} disabled={disabled} loading={loading} onPageChange={setOrdersPage} onChanged={refresh}/>}
          {tab==="print"&&<FoodOwnerPrint companyId={companyId} data={data} disabled={disabled} onChanged={refresh}/>}
          {tab==="cashier"&&<Suspense fallback={<p role="status" className="p-4 text-sm text-muted-foreground">Carregando caixa...</p>}><FoodCashierPanel companyId={companyId} companyName={companyName} role={role} readOnly={adminMode&&!adminCanWrite}/></Suspense>}
          {tab==="reports"&&<Suspense fallback={<p role="status" className="p-4 text-sm text-muted-foreground">Carregando relatórios...</p>}><FoodOwnerReports companyId={companyId}/></Suspense>}
          {tab==="team"&&<Card data-food-team-card className="border-[#e7ebe8] shadow-none"><CardContent><TeamManagement companyId={companyId} scope={adminMode?"admin":"tenant"} actorRole={adminMode?(adminCanWrite?"superadmin":"viewer"):role} currentUserId={userId} onChanged={()=>void refresh()}/></CardContent></Card>}
          {tab==="logs"&&<Card className="gap-3 border-[#e7ebe8] shadow-none"><CardHeader><CardTitle className="flex items-center gap-2 text-sm"><Settings2 className="size-4"/> Histórico auditável</CardTitle></CardHeader>
            <CardContent data-food-group className="space-y-2">{logs.length===0?<p className="text-sm text-muted-foreground">Nenhum evento registrado.</p>:
              logs.map(item=><div className="flex flex-wrap justify-between gap-2 border-b border-[#edf0ed] py-2.5 text-xs last:border-0" key={item.id} data-food-row>
                <div><p className="font-medium">{item.event}</p><p className="mt-1 text-muted-foreground">{item.actorEmail}</p></div>
                <time className="text-muted-foreground">{new Date(item.createdAt).toLocaleString("pt-BR")}</time>
              </div>)}</CardContent></Card>}
        </>}
      </section>
    </div>
    <Dialog open={Boolean(viewing)} onOpenChange={open=>{if(!open)setViewing(null)}}>
      <DialogContent className="max-h-[85svh] overflow-y-auto">
        <DialogTitle>Comanda da mesa</DialogTitle>
        <DialogDescription>Confira os pedidos e os detalhes do atendimento.</DialogDescription>
        {viewing&&data&&<FoodCheckHistoryPanel key={viewing} companyId={companyId} checkId={viewing}
          tables={data.tables} canMove={!disabled} onChanged={refresh}/>}
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(closing)} onOpenChange={value=>{if(!value&&!busy)setClosing(null)}}>
      <DialogContent className="gap-4"><DialogTitle>Encerrar atendimento da mesa?</DialogTitle>
        <DialogDescription>Confira se todos os pedidos estão prontos e se o caixa registrou exatamente o valor devido. A mesa não será encerrada com saldo pendente. Este encerramento não emite nota fiscal.</DialogDescription>
        <div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={()=>setClosing(null)}>Voltar</Button><Button disabled={busy} onClick={()=>void closeCheck()}>Confirmar encerramento</Button></div>
      </DialogContent>
    </Dialog>
  </main>
}
