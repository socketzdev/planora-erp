import { useCallback, useEffect, useState } from "react"
import { AlertCircle, Banknote, ClipboardList, LayoutGrid, Package, Printer, RefreshCw, UtensilsCrossed } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { adminClient, AuthApiError, type AdminFoodPanelSnapshot } from "@/lib/auth-client"

type Tab="overview"|"tables"|"orders"|"menu"|"stock"|"prints"|"cash"
const tabs:{id:Tab;label:string;icon:typeof LayoutGrid}[]=[
  {id:"overview",label:"Resumo",icon:LayoutGrid},
  {id:"tables",label:"Mesas",icon:LayoutGrid},
  {id:"orders",label:"Pedidos",icon:ClipboardList},
  {id:"menu",label:"Cardápio",icon:UtensilsCrossed},
  {id:"stock",label:"Estoque",icon:Package},
  {id:"prints",label:"Impressão",icon:Printer},
  {id:"cash",label:"Caixa",icon:Banknote},
]
const currency=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"})
const brl=(cents:number)=>currency.format(cents/100)
const clock=(time:number)=>new Date(time).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})
function elapsed(start:number,now:number){
  const n=Math.max(0,Math.floor((now-start)/60000))
  return n<60?n+" min":Math.floor(n/60)+"h "+String(n%60).padStart(2,"0")+"min"
}
const statusLabel:Record<string,string>={
  confirmed:"Confirmado",preparing:"Preparando",ready:"Pronto",
  dispatched:"Em entrega",delivered:"Entregue",cancelled:"Cancelado",
  queued:"Na fila",claimed:"Imprimindo",uncertain:"Conferir papel",
  failed:"Falha",printed:"Impresso",
}
function Empty({children}:{children:string}){
  return <p className="rounded-xl border border-dashed border-[#e6ebe7] px-4 py-8 text-center text-sm text-muted-foreground">{children}</p>
}

function panelErrorMessage(reason:unknown):string {
  if(reason instanceof AuthApiError){
    if(reason.code==="NOT_FOUND" || (reason.status===404 && reason.code==="REQUEST_FAILED"))
      return "A API ainda não reconhece a rota do painel Food (HTTP 404). Reinicie o servidor com npm run dev:api e atualize a página. Em produção, publique também a versão atualizada do backend e confira o proxy de /api."
    if(reason.code==="INVALID_RESPONSE")
      return "O painel recebeu uma resposta inesperada. Verifique se /api está chegando ao backend Node.js e não retornando uma página HTML."
    if(reason.code==="NETWORK")
      return "Não foi possível conectar à API. Inicie ou reinicie o backend com npm run dev:api e confira a porta 8787."
    if(reason.status===500 || reason.code==="INTERNAL_ERROR")
      return "O backend encontrou um erro ao consultar o restaurante (HTTP 500). Confira os logs do terminal da API antes de tentar novamente."
    return reason.message
  }
  return reason instanceof Error ? reason.message : "Não foi possível carregar a operação do restaurante."
}

export function AdminFoodPanel({companyId,onAccessRevoked}:{companyId:string;onAccessRevoked:()=>void}){
  const [data,setData]=useState<AdminFoodPanelSnapshot|null>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [refreshKey,setRefreshKey]=useState(0)
  const [tab,setTab]=useState<Tab>("overview")
  const [now,setNow]=useState(()=>Date.now())

  const reload=useCallback(()=>setRefreshKey(n=>n+1),[])
  useEffect(()=>{
    let live=true
    setLoading(true);setData(null);setError("")
    adminClient.foodPanel(companyId).then(result=>{
      if(live){setData(result.panel);setError("")}
    }).catch(reason=>{
      if(!live)return
      if(reason instanceof AuthApiError && ["UNAUTHENTICATED","FORBIDDEN"].includes(reason.code)){
        onAccessRevoked();return
      }
      setError(panelErrorMessage(reason))
    }).finally(()=>{if(live)setLoading(false)})
    return()=>{live=false}
  },[companyId,refreshKey,onAccessRevoked])
  useEffect(()=>{
    const timer=window.setInterval(()=>setNow(Date.now()),30000)
    return()=>window.clearInterval(timer)
  },[])

  if(error)return <Card className="border-[#e6eae7] py-6 shadow-none"><CardContent className="space-y-3">
    <p role="alert" className="flex items-start gap-2 text-sm text-red-700"><AlertCircle className="mt-0.5 size-4 shrink-0"/>{error}</p>
    <Button variant="outline" size="sm" onClick={reload}><RefreshCw className="size-4"/> Tentar novamente</Button>
  </CardContent></Card>
  if(!data||loading)return <div role="status" className="rounded-2xl border border-[#e8ece8] bg-white p-7 text-sm text-muted-foreground">Carregando operação real da empresa...</div>

  const s=data.summary
  return <section data-admin-food-panel data-company-id={data.companyId} className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="flex flex-wrap items-center gap-2"><h2 className="text-[16px] font-semibold tracking-tight">Operação Planora Food</h2>
          <Badge variant="outline">Somente consulta</Badge></div>
        <p className="mt-1 text-[12px] text-muted-foreground">Dados reais de {data.companyName}, sem assumir a conta do proprietário.</p></div>
      <Button type="button" size="sm" variant="outline" onClick={reload} aria-label="Atualizar operação Food">
        <RefreshCw className="size-4"/> Atualizar</Button>
    </div>
    {data.status!=="ready"?<div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
      <p className="text-sm font-semibold text-amber-900">Ambiente Food ainda não preparado</p>
      <p className="mt-2 text-xs text-amber-800">Prepare o ambiente da empresa na página de detalhes antes de abrir a operação. Nenhum painel fictício será exibido.</p>
    </div>:<>
      <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
        {[
          {label:"Mesas ocupadas",value:s.occupiedTables+" / "+s.totalTables,note:"Ocupação atual"},
          {label:"Pedidos recentes",value:s.ordersLast24h,note:"Últimas 24 horas"},
          {label:"Pedidos pendentes",value:s.pendingOrders,note:"Aguardam conclusão"},
          {label:"Impressões pendentes",value:s.pendingPrints,note:"Fila e revisões"},
        ].map(item=><Card key={item.label} className="gap-1 rounded-2xl border-[#e5eae6] py-4 shadow-none"><CardContent className="space-y-1 px-4">
          <p className="text-[11px] text-muted-foreground">{item.label}</p>
          <p className="mt-2 text-[23px] font-semibold tracking-tight">{item.value}</p>
          <p className="text-[11px] text-muted-foreground">{item.note}</p>
        </CardContent></Card>)}
      </div>
      <nav aria-label="Painéis da empresa" className="flex gap-1 overflow-x-auto rounded-xl border border-[#e6ece7] bg-[#fafcfb] p-1.5">
        {tabs.map(t=><button type="button" key={t.id} onClick={()=>setTab(t.id)}
          aria-current={tab===t.id?"page":undefined}
          className={"flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[12px] font-medium transition-colors "+
            (tab===t.id?"bg-white text-[#267249] shadow-sm":"text-muted-foreground hover:bg-white/70")}>
          <t.icon className="size-4"/>{t.label}</button>)}
      </nav>
      {tab==="overview"&&<div className="grid gap-3 md:grid-cols-2">
        <Card className="border-[#e6ebe7] shadow-none"><CardContent className="space-y-3">
          <h3 className="text-sm font-semibold">Acompanhamento de mesas</h3>
          <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">Livres</span><strong>{s.totalTables-s.occupiedTables}</strong></div>
          <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">Ocupadas</span><strong>{s.occupiedTables}</strong></div>
          <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">Comandas abertas</span><strong>{s.openChecks}</strong></div>
        </CardContent></Card>
        <Card className="border-[#e6ebe7] shadow-none"><CardContent className="space-y-3">
          <h3 className="text-sm font-semibold">Estado da operação</h3>
          <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">Produtos ativos</span><strong>{s.totalProducts}</strong></div>
          <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">Ingredientes abaixo do mínimo</span><strong>{s.lowStock}</strong></div>
          <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">Turno de caixa</span>
            <Badge variant={data.cash.shiftOpen?"success":"secondary"}>{data.cash.shiftOpen?"Aberto":"Fechado"}</Badge></div>
        </CardContent></Card>
      </div>}
      {tab==="tables"&&(data.tables.length===0?<Empty>Nenhuma mesa cadastrada neste restaurante.</Empty>:
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {data.tables.map(table=><div key={table.number}
            className={"min-w-0 space-y-2 rounded-2xl border p-4 "+(table.occupied?"border-red-200 bg-red-50/60":"border-emerald-200 bg-emerald-50/60")}>
            <div className="flex items-center justify-between gap-2"><p className="text-base font-semibold">Mesa {table.number}</p>
              <span aria-label={table.occupied?"Ocupada":"Livre"} className={"size-2.5 shrink-0 rounded-full "+(table.occupied?"bg-red-500":"bg-emerald-500")}/></div>
            <p className="min-h-4 break-words text-[12px]">{table.guestName??"Livre"}</p>
            <p className="text-[11px] text-muted-foreground">{table.openedAt?elapsed(table.openedAt,now):"Sem atendimento"}</p>
          </div>)}</div>)}
      {tab==="orders"&&(data.orders.length===0?<Empty>Nenhum pedido registrado neste restaurante.</Empty>:
        <div className="space-y-2">{data.orders.map(order=><Card key={order.id} className="rounded-xl border-[#e6ebe7] py-3 shadow-none"><CardContent className="flex flex-wrap items-center justify-between gap-3 px-4">
          <div className="min-w-0"><p className="break-words text-sm font-semibold">
            {order.channel==="table"?"Mesa "+(order.tableNumber??"?"):"Entrega"} · {order.customerName}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">{clock(order.createdAt)} · {brl(order.totalCents)}</p></div>
          <Badge variant={order.status==="delivered"?"success":order.status==="cancelled"?"destructive":"secondary"}>
            {statusLabel[order.status]??order.status}</Badge>
        </CardContent></Card>)}</div>)}
      {tab==="menu"&&(data.products.length===0?<Empty>O cardápio está vazio.</Empty>:
        <div className="grid gap-2 sm:grid-cols-2">{data.products.map((item,i)=><div key={i} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-[#e6ebe7] p-4">
          <div className="min-w-0"><p className="truncate text-sm font-medium">{item.name}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">{item.stockTracked?"Estoque monitorado":"Sem ficha técnica"}</p></div>
          <div className="shrink-0 text-right"><p className="text-sm font-semibold">{brl(item.priceCents)}</p>
            <p className={"mt-1 text-[11px] "+(item.available?"text-emerald-700":"text-red-700")}>{item.available?"Disponível":"Indisponível"}</p></div>
        </div>)}</div>)}
      {tab==="stock"&&(data.stock.length===0?<Empty>Nenhum ingrediente cadastrado.</Empty>:
        <div className="grid gap-2 sm:grid-cols-2">{data.stock.map((item,i)=><div key={i} className="flex items-center justify-between gap-3 rounded-xl border border-[#e6ebe7] p-4">
          <div className="min-w-0"><p className="text-sm font-medium">{item.name}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">Mínimo {item.minimumQuantity} {item.unit}</p></div>
          <div className="text-right"><p className="text-sm font-semibold">{item.quantity} {item.unit}</p>
            {item.quantity<=item.minimumQuantity&&<Badge variant="destructive">Baixo</Badge>}</div>
        </div>)}</div>)}
      {tab==="prints"&&(data.printJobs.length===0?<Empty>Nenhuma comanda na fila.</Empty>:
        <div className="space-y-2">{data.printJobs.map(job=><div key={job.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e6ebe7] p-4">
          <div className="min-w-0"><p className="text-sm font-medium">{job.customerName}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">{clock(job.createdAt)} · {job.attempts} tentativa(s)</p></div>
          <Badge variant={job.status==="confirmed"?"success":job.status==="failed"||job.status==="uncertain"?"destructive":"secondary"}>
            {job.lastError==='ORDER_CANCELLED'?'Pedido cancelado':statusLabel[job.status]??job.status}</Badge>
        </div>)}</div>)}
      {tab==="cash"&&<Card className="border-[#e6ebe7] shadow-none"><CardContent className="space-y-4">
        <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Turno de caixa</h3>
          <Badge variant={data.cash.shiftOpen?"success":"secondary"}>{data.cash.shiftOpen?"Aberto":"Fechado"}</Badge></div>
        {data.cash.shiftOpen?<div className="space-y-2 text-sm">
          <p>Aberto em {clock(data.cash.openedAt??data.capturedAt)}</p>
          <p>Fundo inicial declarado: <strong>{brl(data.cash.openingCashCents??0)}</strong></p>
        </div>:<p className="text-xs text-muted-foreground">Nenhum turno aberto.</p>}
        <p className="text-[11px] leading-relaxed text-muted-foreground">Esta tela não confere pagamentos bancários, não altera o caixa e não emite notas fiscais.</p>
      </CardContent></Card>}
      <p className="text-[11px] text-muted-foreground">Consulta realizada às {clock(data.capturedAt)}. Atualize para verificar novas comandas. Operações e pagamentos exigem acesso próprio de um funcionário do restaurante.</p>
    </>}
  </section>
}
