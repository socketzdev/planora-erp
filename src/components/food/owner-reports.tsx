import { useCallback, useEffect, useState } from "react"
import { FoodEmptyArtwork } from "./food-artwork"
import { AlertTriangle, BarChart3, Banknote, ClipboardList, Printer, RefreshCw } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { brl, foodClient, type FoodReport } from "@/lib/api/food"

export function FoodOwnerReports({companyId}:{companyId:string}){
  const [days,setDays]=useState<7|30>(7)
  const [report,setReport]=useState<FoodReport|null>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const refresh=useCallback(async()=>{
    setLoading(true)
    setReport(null)
    try{const response=await foodClient.report(companyId,days);setReport(response.report);setError("")}
    catch(reason){setReport(null);setError(reason instanceof Error?reason.message:"Não foi possível consultar os relatórios.")}
    finally{setLoading(false)}
  },[companyId,days])
  useEffect(()=>{void refresh()},[refresh])
  const metrics=report?[
    {label:"Pedidos registrados",value:String(report.orders.accepted),hint:report.orders.cancelled+" cancelado(s)",icon:ClipboardList},
    {label:"Valor dos pedidos",value:brl(report.orders.totalCents),hint:"Não representa lucro ou caixa",icon:BarChart3},
    {label:"Pagamentos informados",value:brl(report.payments.totalCents),hint:"Sem confirmação bancária",icon:Banknote},
    {label:"Despesas lançadas",value:brl(report.expenses.totalCents),hint:"Registros manuais de gastos",icon:Printer},
  ]:[]
  return <section className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-base font-semibold">Relatórios operacionais</h2>
        <p className="mt-1 text-xs text-muted-foreground">Acompanhamento do restaurante com dados registrados, sem projeções artificiais.</p></div>
      <div className="flex items-center gap-2">
        <div data-food-segments role="group" aria-label="Período de relatório" className="flex rounded-xl border border-border bg-muted p-1">
          {([7,30] as const).map(d=><Button type="button" variant="ghost" size="sm" key={d} onClick={()=>setDays(d)}
            aria-pressed={days===d} className={"h-8 rounded-lg px-3 text-[12px] font-medium "+(days===d?"bg-white text-accent-foreground shadow-sm hover:bg-white":"text-muted-foreground")}>
            {d} dias</Button>)}
        </div>
        <Button size="icon" variant="outline" aria-label="Atualizar relatório" disabled={loading} onClick={()=>void refresh()}><RefreshCw className="size-4"/></Button>
      </div>
    </div>
    {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {loading&&!report?<p role="status" className="py-7 text-sm text-muted-foreground">Calculando indicadores...</p>:report&&<>
      <p className="text-[11px] text-muted-foreground">Janela móvel: {new Date(report.windowStart).toLocaleString("pt-BR")} até {new Date(report.windowEnd).toLocaleString("pt-BR")}</p>
      <div data-food-metrics className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{metrics.map(item=><Card key={item.label} className="gap-2 rounded-xl border-border/70 bg-white py-5 shadow-none">
        <CardContent><div className="flex items-center justify-between gap-2"><p className="text-xs text-muted-foreground">{item.label}</p><item.icon className="size-4 text-muted-foreground"/></div>
          <p className="mt-3 text-[28px] font-semibold leading-none tracking-[-.045em] text-foreground">{item.value}</p>
          <p className="mt-2 text-[11px] text-muted-foreground">{item.hint}</p>
        </CardContent>
      </Card>)}</div>
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_330px]">
        <Card className="gap-4 rounded-xl border-border/70 bg-white shadow-none"><CardHeader><CardTitle className="text-sm">Produtos mais pedidos</CardTitle></CardHeader>
          <CardContent data-food-group className="space-y-2">
            {!report.popularItems.length?<FoodEmptyArtwork kind="reports" heading="Sem vendas neste período" description="Os produtos mais vendidos aparecerão aqui."/>:
              report.popularItems.map((item,index)=><div data-food-row key={item.productId} className="flex items-center justify-between gap-3 border-b border-border py-3 text-sm last:border-0">
                <div className="flex min-w-0 items-center gap-3"><span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted/60 text-xs font-semibold text-muted-foreground">{index+1}</span>
                  <div className="min-w-0"><p className="truncate font-medium">{item.name}</p><p className="mt-1 text-xs text-muted-foreground">{item.quantity} unidades · total dos pedidos: {brl(item.orderValueCents)}</p></div></div>
                <Badge variant="secondary">{item.quantity} un.</Badge>
              </div>)}
          </CardContent>
        </Card>
        <div className="space-y-4">
          <Card className="gap-4 rounded-xl border-border/70 bg-white shadow-none"><CardHeader><CardTitle className="text-sm">Recebimentos informados</CardTitle></CardHeader><CardContent className="space-y-3">
            {[["Dinheiro",report.payments.byMethod.cash],["Pix externo",report.payments.byMethod.pix],["Cartão externo",report.payments.byMethod.card]].map(([label,value])=><div key={String(label)} className="flex justify-between gap-3 text-sm"><span className="text-muted-foreground">{label}</span><strong>{brl(Number(value))}</strong></div>)}
            <p className="border-t pt-3 text-xs leading-relaxed text-muted-foreground">{report.payments.disclaimer}</p>
          </CardContent></Card>
          <Card className="gap-4 rounded-xl border-border/70 bg-white shadow-none"><CardHeader><CardTitle className="text-sm">Estoque monitorado</CardTitle></CardHeader><CardContent className="space-y-3">
            <div className="flex items-center justify-between text-sm"><span>Produtos com ficha</span><strong>{report.stock.trackedProducts}</strong></div>
            <div className="flex items-center justify-between text-sm"><span>Ingredientes cadastrados</span><strong>{report.stock.items}</strong></div>
            <div className="flex items-center justify-between text-sm"><span className="inline-flex items-center gap-1.5">{report.stock.lowCount>0&&<AlertTriangle className="size-4 text-amber-600"/>} Abaixo do limite</span>
              <Badge variant={report.stock.lowCount>0?"destructive":"success"}>{report.stock.lowCount}</Badge></div>
          </CardContent></Card>
          <p className="px-1 text-xs text-muted-foreground">Despesas são lançamentos manuais. Ainda não existe apuração completa de CMV, impostos ou lucro; a emissão fiscal requer integração homologada.</p>
        </div>
      </div>
    </>}
  </section>
}
