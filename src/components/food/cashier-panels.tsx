import { Banknote, CheckCircle2, Clock3, CreditCard, ReceiptText } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { brl, type FoodCashRegister } from "@/lib/api/food"

export const paymentMethodLabel:Record<string,string>={cash:"Dinheiro",pix:"Pix informado",card:"Cartão informado"}
export function RegisterSummary({data}:{data:FoodCashRegister}){
  const openBalance=[...data.checks,...data.deliveries,...(data.counterOrders??[])].reduce((n,c)=>n+Math.max(0,c.remainingCents),0)
  const values=[
    {label:"Comandas abertas",value:String(data.checks.length),icon:ReceiptText},
    {label:"Saldo a receber",value:brl(openBalance),icon:CreditCard},
    {label:"Dinheiro esperado",value:data.shift?brl(data.shift.expectedCashCents):"Turno fechado",icon:Banknote},
  ]
  return <div data-food-cash-metrics className="grid gap-3 sm:grid-cols-3">{values.map(item=><Card key={item.label} className="gap-2 rounded-xl border-border/70 bg-white py-5 shadow-none">
    <CardContent><div className="flex items-center justify-between text-xs text-muted-foreground"><span>{item.label}</span><item.icon className="size-[18px] text-muted-foreground"/></div>
      <p className="mt-4 text-[26px] font-semibold tracking-[-.045em] text-foreground">{item.value}</p></CardContent>
  </Card>)}</div>
}

export function RegisterAccounts({data,selected,onSelect}:{data:FoodCashRegister;selected:string;onSelect:(value:string)=>void}){
  const accounts=[...data.checks,...data.deliveries,...(data.counterOrders??[])].filter(item=>item.remainingCents>0)
  return <Card className="gap-4 rounded-xl border-border/70 bg-white shadow-none">
    <CardHeader><CardTitle className="text-sm">Contas a receber</CardTitle></CardHeader>
    <CardContent data-food-group className="space-y-2">
      {!accounts.length?<div className="flex flex-col items-center gap-2 py-6 text-center"><CheckCircle2 className="size-6 text-primary"/><p className="text-sm font-medium">Nenhum saldo pendente</p><p className="text-xs text-muted-foreground">Atualize para conferir novas comandas.</p></div>:
        accounts.map(item=>{
          const key=item.targetType+":"+item.targetId
          return <Button data-food-row type="button" variant="ghost" key={key} onClick={()=>onSelect(key)} aria-pressed={selected===key}
            className={"h-auto min-h-[78px] w-full flex-wrap justify-between gap-3 whitespace-normal rounded-2xl border p-3.5 text-left shadow-none transition-colors "+(selected===key?"border-primary/30 bg-accent hover:bg-accent":"border-border bg-white hover:bg-muted/30")}>
            <div className="min-w-0"><p className="truncate text-sm font-semibold">{item.targetType==="check"?"Mesa "+(item.tableNumber??"?"):item.targetType==="counter"?"Balcão":"Entrega"} · {item.guestName??item.customerName}</p>
              <p className="mt-1 text-xs text-muted-foreground">{brl(item.paidCents)} de {brl(item.totalCents)} informado(s)</p></div>
            <div className="shrink-0 text-right"><p className="text-sm font-semibold">{brl(item.remainingCents)}</p><Badge variant="outline">Pendente</Badge></div>
          </Button>
        })}
    </CardContent>
  </Card>
}

export function RegisterHistory({data,allowVoid,onVoid}:{data:FoodCashRegister;allowVoid:boolean;onVoid:(id:string)=>void}){
  return <div className="space-y-5">
    <Card className="gap-4 rounded-xl border-border/70 bg-white shadow-none">
      <CardHeader><CardTitle className="text-sm">Lançamentos recentes</CardTitle></CardHeader>
      <CardContent data-food-group className="space-y-2">
        {!data.payments.length?<p className="py-5 text-sm text-muted-foreground">Nenhum pagamento registrado.</p>:
          data.payments.map(item=><div data-food-row key={item.id} className="flex items-start justify-between gap-3 border-b border-border py-3 last:border-0">
            <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold">{brl(item.amountCents)}</p><Badge variant={item.voidedAt?"destructive":"secondary"}>{item.voidedAt?"Anulado":paymentMethodLabel[item.method]}</Badge>{item.shareLabel&&<Badge variant="outline">{item.shareLabel}</Badge>}</div>
              <p className="mt-1 text-xs text-muted-foreground">{item.operatorEmail} · {new Date(item.recordedAt).toLocaleString("pt-BR")}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">{item.externalReference||"Registro manual do operador"}</p></div>
            {allowVoid&&!item.voidedAt&&data.shift?.id===item.shiftId&&<Button variant="outline" size="sm" onClick={()=>onVoid(item.id)}>Corrigir</Button>}
          </div>)}
      </CardContent>
    </Card>
    <Card className="gap-4 rounded-xl border-border/70 bg-white shadow-none">
      <CardHeader><CardTitle className="text-sm">Últimos turnos encerrados</CardTitle></CardHeader>
      <CardContent data-food-group className="space-y-2">
        {!data.lastShifts.length?<p className="py-5 text-sm text-muted-foreground">Nenhum fechamento registrado.</p>:
          data.lastShifts.map(shift=><div data-food-row key={shift.id} className="flex items-start justify-between gap-3 border-b border-border py-3 text-xs last:border-0">
            <div><p className="font-semibold">{new Date(shift.closedAt??shift.openedAt).toLocaleString("pt-BR")}</p>
              <p className="mt-1 text-muted-foreground">Esperado: {brl(shift.expectedCashCents)} · Contado: {brl(shift.countedCashCents??0)}</p></div>
            <Badge variant={shift.differenceCents===0?"success":"secondary"}>{shift.differenceCents===0?"Conferido":"Diferença "+brl(shift.differenceCents??0)}</Badge>
          </div>)}
      </CardContent>
    </Card>
  </div>
}

export function RegisterMovements({data}:{data:FoodCashRegister}){
  return <Card className="gap-4 rounded-xl border-border/70 bg-white shadow-none">
    <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><Clock3 className="size-4"/> Movimentações do turno</CardTitle></CardHeader>
    <CardContent data-food-group className="space-y-2">
      {!data.movements.length?<p className="py-3 text-sm text-muted-foreground">Sem entradas ou saídas manuais.</p>:
        data.movements.map(item=><div data-food-row key={item.id} className="flex items-start justify-between gap-3 border-b border-border py-2 text-xs last:border-0">
          <div><p className="font-semibold">{item.reason}</p><p className="mt-1 text-muted-foreground">{new Date(item.createdAt).toLocaleTimeString("pt-BR")}</p></div>
          <p className={item.direction==="in"?"font-semibold text-emerald-700":"font-semibold text-rose-700"}>{item.direction==="in"?"+":"-"}{brl(item.amountCents)}</p>
        </div>)}
    </CardContent>
  </Card>
}
