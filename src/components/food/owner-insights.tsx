import { useCallback, useEffect, useState, type FormEvent } from "react"
import { ArrowDownRight, ArrowUpRight, BarChart3, Plus, TrendingUp } from "lucide-react"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { brl, foodClient, type FoodExpense, type FoodReport } from "@/lib/api/food"

const categories={
  supplies:"Insumos e compras",rent:"Aluguel",staff:"Equipe",
  utilities:"Contas e serviços",other:"Outros",
} satisfies Record<FoodExpense["category"],string>

const moneyInputToCents=(value:string)=>{
  const match=/^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(value.trim())
  if(!match)return null
  const cents=Number(match[1])*100+Number((match[2]??"").padEnd(2,"0"))
  return cents>0&&cents<=100000000?cents:null
}

export function FoodOwnerInsights({companyId}:{companyId:string}){
  const [days,setDays]=useState<7|30>(7)
  const [report,setReport]=useState<FoodReport|null>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [open,setOpen]=useState(false)
  const [description,setDescription]=useState("")
  const [category,setCategory]=useState<FoodExpense["category"]>("supplies")
  const [amount,setAmount]=useState("")
  const [saving,setSaving]=useState(false)
  const [formError,setFormError]=useState("")
  const [requestKey,setRequestKey]=useState(()=>crypto.randomUUID())
  const [revision,setRevision]=useState(0)

  useEffect(()=>{
    let active=true
    foodClient.report(companyId,days).then(response=>{
      if(!active)return
      setReport(response.report);setError("");setLoading(false)
    }).catch(reason=>{
      if(!active)return
      setReport(null);setError(reason instanceof Error?reason.message:"Não foi possível ler os indicadores.")
      setLoading(false)
    })
    return()=>{active=false}
  },[companyId,days,revision])

  const refresh=useCallback(()=>{
    setLoading(true)
    setRevision(value=>value+1)
  },[])

  async function submitExpense(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const cents=moneyInputToCents(amount)
    if(!cents||description.trim().length<3||saving)return
    setSaving(true);setFormError("")
    try{
      await foodClient.recordExpense(companyId,description.trim(),category,cents,requestKey)
      setOpen(false);setDescription("");setAmount("");setCategory("supplies")
      setRequestKey(crypto.randomUUID())
      refresh()
    }catch(reason){setFormError(reason instanceof Error?reason.message:"Não foi possível registrar a despesa.")}
    finally{setSaving(false)}
  }

  const top=report?.popularItems.slice(0,6)??[]
  const products=top.map(item=>({name:item.name.length>21?item.name.slice(0,19)+"…":item.name,units:item.quantity}))
  const methods=report?[
    {name:"Dinheiro",value:report.payments.byMethod.cash/100},
    {name:"Pix",value:report.payments.byMethod.pix/100},
    {name:"Cartão",value:report.payments.byMethod.card/100},
  ]:[]
  const payments=methods.filter(item=>item.value>0)
  const expenseSum=report?.expenses.totalCents??0
  const partialBalance=(report?.payments.totalCents??0)-expenseSum

  return <section data-food-insights aria-label="Indicadores financeiros e de vendas" className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-[16px] font-semibold tracking-tight">Desempenho do restaurante</h2>
        <p className="mt-1 text-[12px] text-muted-foreground">Vendas, recebimentos e despesas registrados no sistema.</p>
      </div>
      <div className="flex items-center gap-2">
        <div role="group" aria-label="Período dos indicadores" className="inline-flex rounded-xl bg-muted p-1">
          {([7,30] as const).map(period=><Button key={period} type="button" size="sm" variant="ghost"
            aria-pressed={days===period} onClick={()=>{setDays(period);setLoading(true);setReport(null)}}
            className={"h-8 rounded-lg px-3 text-xs "+(days===period?"bg-background shadow-sm":"text-muted-foreground")}>{period} dias</Button>)}
        </div>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild><Button size="sm" variant="outline" className="h-9 rounded-xl"><Plus className="size-4"/> Despesa</Button></SheetTrigger>
          <SheetContent side="right" data-planora-ios-dialog className="w-full gap-5 overflow-y-auto p-6 sm:max-w-md">
            <SheetHeader className="px-0 pt-5">
              <SheetTitle>Registrar despesa</SheetTitle>
              <SheetDescription>Registre somente gastos reais do restaurante. Não equivale a um comprovante bancário.</SheetDescription>
            </SheetHeader>
            <form onSubmit={event=>void submitExpense(event)} className="space-y-4">
              <label className="block space-y-2 text-sm font-medium">Descrição
                <Input maxLength={120} required placeholder="Ex.: compra de farinha" value={description} onChange={event=>{setDescription(event.target.value);setRequestKey(crypto.randomUUID())}}/>
              </label>
              <label className="block space-y-2 text-sm font-medium">Categoria
                <Select value={category} onValueChange={value=>{setCategory(value as FoodExpense["category"]);setRequestKey(crypto.randomUUID())}}>
                  <SelectTrigger aria-label="Categoria da despesa" className="w-full"><SelectValue/></SelectTrigger>
                  <SelectContent>{Object.entries(categories).map(([key,label])=><SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent>
                </Select>
              </label>
              <label className="block space-y-2 text-sm font-medium">Valor (R$)
                <Input inputMode="decimal" required placeholder="0,00" value={amount} onChange={event=>{setAmount(event.target.value);setRequestKey(crypto.randomUUID())}}/>
              </label>
              {formError&&<p role="alert" className="text-sm text-destructive">{formError}</p>}
              <Button type="submit" className="h-11 w-full" disabled={saving||!moneyInputToCents(amount)||description.trim().length<3}>{saving?"Registrando...":"Registrar despesa"}</Button>
            </form>
          </SheetContent>
        </Sheet>
      </div>
    </div>
    {error&&<div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{error}<Button variant="link" className="ml-2 h-auto p-0" onClick={refresh}>Tentar novamente</Button></div>}
    {loading&&!report?<div className="grid gap-3 sm:grid-cols-3">{[0,1,2].map(value=><Skeleton key={value} className="h-24 rounded-2xl"/>)}</div>:report&&<>
      <div data-food-financial-metrics className="grid gap-3 sm:grid-cols-3">
        {[
          {title:"Pedidos registrados",value:brl(report.orders.totalCents),description:"Valor de pedidos, não recebimento",icon:TrendingUp},
          {title:"Recebimentos informados",value:brl(report.payments.totalCents),description:"Lançamentos manuais do caixa",icon:ArrowUpRight},
          {title:"Despesas lançadas",value:brl(expenseSum),description:"Gastos cadastrados pela gestão",icon:ArrowDownRight},
        ].map(metric=><Card key={metric.title} className="gap-2 rounded-2xl border-border/75 py-4 shadow-none">
          <CardContent className="space-y-2 px-4 sm:px-5">
            <div className="flex justify-between gap-2"><p className="text-xs text-muted-foreground">{metric.title}</p><metric.icon className="size-4 text-muted-foreground"/></div>
            <p className="truncate text-2xl font-semibold tracking-tight tabular-nums">{metric.value}</p>
            <p className="text-[11px] text-muted-foreground">{metric.description}</p>
          </CardContent>
        </Card>)}
      </div>
      <div data-food-insight-charts className="grid min-w-0 gap-4 @min-[800px]/food-overview:grid-cols-[minmax(0,1.25fr)_minmax(0,.75fr)]">
        <Card className="min-w-0 gap-1 rounded-2xl border-border/75 py-4 shadow-none">
          <CardHeader className="px-4 sm:px-5"><CardTitle className="text-sm">Produtos mais vendidos</CardTitle>
            <p className="text-xs text-muted-foreground">Quantidade real nos últimos {days} dias</p></CardHeader>
          <CardContent className="px-3 sm:px-4">
            {top.length?<ChartContainer className="h-[235px] min-h-[200px]" config={{units:{label:"Unidades",color:"var(--primary)"}}}>
              <BarChart accessibilityLayer data={products} margin={{top:8,right:14,left:-23,bottom:4}}>
                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3"/>
                <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{fontSize:10}} interval={0} angle={-22} textAnchor="end" height={52}/>
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{fontSize:10}}/>
                <ChartTooltip content={<ChartTooltipContent/>} cursor={{fill:"var(--muted)"}}/>
                <Bar dataKey="units" fill="var(--color-units)" radius={[5,5,0,0]} maxBarSize={44}/>
              </BarChart>
            </ChartContainer>:<div className="flex h-48 flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground"><BarChart3 className="size-6"/> Sem vendas registradas neste período.</div>}
          </CardContent>
        </Card>
        <Card className="min-w-0 gap-2 rounded-2xl border-border/75 py-4 shadow-none">
          <CardHeader className="px-4 sm:px-5"><CardTitle className="text-sm">Recebimentos por método</CardTitle>
            <p className="text-xs text-muted-foreground">Valores informados pelos operadores</p></CardHeader>
          <CardContent className="space-y-4 px-4 sm:px-5">
            {payments.length?<ChartContainer className="h-[175px] min-h-[160px]" config={{value:{label:"Valor em R$",color:"var(--primary)"}}}>
              <BarChart accessibilityLayer layout="vertical" data={payments} margin={{top:0,right:12,left:-8,bottom:0}}>
                <CartesianGrid horizontal={false} stroke="var(--border)"/>
                <XAxis type="number" hide/>
                <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} width={62} tick={{fontSize:11}}/>
                <ChartTooltip content={<ChartTooltipContent/>}/>
                <Bar dataKey="value" fill="var(--color-value)" radius={[0,6,6,0]} maxBarSize={25}/>
              </BarChart>
            </ChartContainer>:<div className="flex h-28 items-center justify-center text-center text-xs text-muted-foreground">Nenhum recebimento registrado.</div>}
            <div className="border-t border-border/70 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="text-muted-foreground">Saldo parcial informado</span><strong className="tabular-nums">{brl(partialBalance)}</strong></div>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">Recebimentos manuais menos despesas cadastradas. Não é lucro nem saldo bancário.</p>
            </div>
          </CardContent>
        </Card>
      </div>
      {report.expenses.items.length>0&&<Card className="gap-2 rounded-2xl border-border/75 py-4 shadow-none">
        <CardHeader className="px-4 sm:px-5"><CardTitle className="text-sm">Despesas recentes</CardTitle></CardHeader>
        <CardContent className="divide-y divide-border/60 px-4 sm:px-5">
          {report.expenses.items.slice(0,4).map(expense=><div key={expense.id} className="flex items-center justify-between gap-3 py-3 text-sm">
            <div className="min-w-0"><p className="truncate font-medium">{expense.description}</p><p className="text-xs text-muted-foreground">{categories[expense.category]}</p></div>
            <strong className="shrink-0 tabular-nums">{brl(expense.amountCents)}</strong>
          </div>)}
        </CardContent>
      </Card>}
    </>}
  </section>
}
