import { ArrowDownLeft, ArrowUpRight, Clock3, MoreHorizontal, Plus, ShoppingBag, TrendingUp, Users } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { PageHeading } from "@/app/page-heading"
import { currency, demoOrders, type Screen } from "@/lib/planora"

const metrics = [
  { label: "Faturamento hoje", value: "R$ 4.892,50", change: "+12,8%", icon: TrendingUp, trend: true },
  { label: "Pedidos realizados", value: "84", change: "+8,2%", icon: ShoppingBag, trend: true },
  { label: "Ticket médio", value: "R$ 58,24", change: "+4,3%", icon: ArrowUpRight, trend: true },
  { label: "Clientes atendidos", value: "67", change: "−2,1%", icon: Users, trend: false },
] as const

const sales = [
  { day: "Seg", value: 42 },
  { day: "Ter", value: 65 },
  { day: "Qua", value: 55 },
  { day: "Qui", value: 80 },
  { day: "Sex", value: 68 },
  { day: "Sáb", value: 98 },
  { day: "Dom", value: 73 },
] as const

export function DashboardPage({ onNavigate }: { onNavigate: (screen: Screen) => void }) {
  return (
    <>
      <PageHeading
        eyebrow="Operação / Dashboard"
        title="Bom dia! 👋"
        description="Acompanhe o que está acontecendo no seu negócio."
        action={<Button className="rounded-xl bg-[#1d251f] text-white hover:bg-[#303b32]" onClick={() => onNavigate("tables")}><Plus className="mr-2 size-4" />Nova comanda</Button>}
      />
      <div className="mb-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(({ label, value, change, icon: Icon, trend }) => (
          <Card key={label} className="planora-card rounded-[20px] border-neutral-100 shadow-none">
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-[12px] font-medium">{label}</span>
                <div className="flex size-9 items-center justify-center rounded-xl bg-[#f7f8f7]"><Icon className="size-[17px]" strokeWidth={1.75}/></div>
              </div>
              <p className="mt-6 text-[27px] font-semibold tracking-[-0.055em]">{value}</p>
              <div className="mt-2 flex items-center gap-2 text-[11px]"><span className={trend ? "font-semibold text-emerald-700" : "font-semibold text-orange-600"}>{change}</span><span className="text-muted-foreground">em relação a ontem</span></div>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.45fr_1fr]">
        <Card className="planora-card rounded-[22px] border-neutral-100 shadow-none">
          <CardContent className="p-6">
            <div className="flex items-start justify-between gap-3">
              <div><h2 className="text-[15px] font-semibold">Visão de vendas</h2><p className="mt-1 text-[12px] text-muted-foreground">Evolução ao longo da semana</p></div>
              <Badge variant="secondary" className="rounded-lg bg-[#f5f7f5] text-[11px] font-medium text-muted-foreground">Últimos 7 dias</Badge>
            </div>
            <div className="mt-9 flex h-[232px] items-end gap-3 border-b border-neutral-100 pb-3 sm:gap-6" role="img" aria-label="Gráfico demonstrativo de vendas por dia da semana">
              {sales.map(({ day, value }) => (
                <div key={day} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-3">
                  <div className="relative flex min-h-0 flex-1 items-end">
                    <div className="w-full rounded-t-[8px] bg-[#dfece0] transition-colors hover:bg-[#93bb95]" style={{ height: String(value) + "%" }} title={day + ": " + String(value) + " pontos de vendas demonstrativas"} />
                  </div>
                  <span className="text-center text-[11px] text-muted-foreground">{day}</span>
                </div>
              ))}
            </div>
            <div className="mt-5 flex items-center gap-2 text-[11px] text-muted-foreground"><span className="size-2 rounded-full bg-[#93bb95]"/>Vendas simuladas · dados ilustrativos</div>
          </CardContent>
        </Card>
        <Card className="planora-card rounded-[22px] border-neutral-100 shadow-none">
          <CardContent className="p-6">
            <div className="flex items-start justify-between">
              <div><h2 className="text-[15px] font-semibold">Pedidos recentes</h2><p className="mt-1 text-[12px] text-muted-foreground">Últimas movimentações</p></div>
              <MoreHorizontal className="size-5 text-muted-foreground" />
            </div>
            <div className="mt-5 divide-y divide-neutral-100">
              {demoOrders.map((order, i) => (
                <div key={order.code} className="flex items-center gap-3 py-[15px]">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#f5f7f5]">{i % 2 === 0 ? <ArrowDownLeft className="size-4 text-[#628f67]" /> : <Clock3 className="size-4 text-[#628f67]" />}</div>
                  <div className="min-w-0 flex-1"><div className="text-[12px] font-semibold">{order.customer}</div><div className="mt-1 truncate text-[11px] text-muted-foreground">{order.summary}</div></div>
                  <div className="text-right"><div className="text-[12px] font-semibold">{currency(order.total)}</div><div className="mt-1 text-[10px] text-muted-foreground">{order.status}</div></div>
                </div>
              ))}
            </div>
            <Button variant="outline" className="mt-3 w-full rounded-xl text-[12px]" onClick={() => onNavigate("orders")}>Ver todos os pedidos <ArrowUpRight className="ml-1 size-3.5"/></Button>
          </CardContent>
        </Card>
      </div>
    </>
  )
}
