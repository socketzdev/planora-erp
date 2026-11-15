import { Link } from "react-router-dom"
import {
  ArrowRight,
  Building2,
  ClipboardList,
  Layers3,
  TrendingUp,
  UtensilsCrossed,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { PageHeading } from "@/components/shared/page-heading"
import { StatCard } from "@/components/shared/stat-card"
import { demoTables } from "@/lib/fixtures"
import { formatMoney, orderTotalCents } from "@/lib/format"
import { useDemoStore } from "@/lib/demo-store"

const quickLinks = [
  {
    to: "/companies",
    title: "Gerenciar empresas",
    description: "Cadastros e estrutura da plataforma",
    icon: Building2,
  },
  {
    to: "/food",
    title: "Abrir Planora Food",
    description: "Mesas, pedidos e atendimento",
    icon: UtensilsCrossed,
  },
  {
    to: "/orders",
    title: "Ver comandas",
    description: "Acompanhe pedidos da demonstração",
    icon: ClipboardList,
  },
]

export function OverviewPage() {
  const companies = useDemoStore((state) => state.companies)
  const orders = useDemoStore((state) => state.orders)
  const openOrders = orders.filter((order) => order.status === "open")
  const grossCents = orders
    .filter((order) => order.status === "closed")
    .reduce((sum, order) => sum + orderTotalCents(order), 0)

  return (
    <>
      <PageHeading
        eyebrow="Seu espaço de trabalho"
        title="Tudo em seu lugar."
        description="Uma visão clara da plataforma. Os números abaixo vêm somente dos dados demonstrativos deste navegador."
        action={
          <Button asChild className="rounded-xl">
            <Link to="/companies">
              <Building2 className="size-4" />
              Ver empresas
            </Link>
          </Button>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Empresas" value={String(companies.length).padStart(2, "0")} hint="Cadastros de demonstração" icon={Building2} />
        <StatCard label="Mesas disponíveis" value={String(demoTables.length - new Set(openOrders.map((o) => o.tableId)).size).padStart(2, "0")} hint="No ambiente Food local" icon={UtensilsCrossed} />
        <StatCard label="Comandas abertas" value={String(openOrders.length).padStart(2, "0")} hint="Pedidos ativos no navegador" icon={ClipboardList} />
        <StatCard label="Valor finalizado" value={formatMoney(grossCents)} hint="Total demonstrativo, não financeiro" icon={TrendingUp} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <section className="planora-surface overflow-hidden rounded-[22px]">
          <div className="flex items-center justify-between gap-4 border-b border-[#f0f1ef] px-6 py-5">
            <div>
              <h2 className="text-[14px] font-semibold tracking-tight">Acessos rápidos</h2>
              <p className="mt-1 text-[12px] text-[#929a92]">Continue de onde quiser</p>
            </div>
            <Layers3 className="size-4 text-[#a1ada1]" />
          </div>
          <div className="divide-y divide-[#f1f2f0] px-3">
            {quickLinks.map(({ to, title, description, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                className="group flex items-center gap-4 rounded-xl px-3 py-5 transition-colors hover:bg-[#fafbfa]"
              >
                <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[#f4f7f3] text-[#6a9569]">
                  <Icon className="size-[19px]" strokeWidth={1.6} />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-[13px] font-semibold text-[#343c34]">{title}</h3>
                  <p className="mt-1 text-[12px] text-[#9ba39b]">{description}</p>
                </div>
                <ArrowRight className="size-4 text-[#aab3aa] transition-transform group-hover:translate-x-0.5" />
              </Link>
            ))}
          </div>
        </section>

        <section className="planora-surface flex flex-col overflow-hidden rounded-[22px]">
          <div className="flex items-center justify-between border-b border-[#f0f1ef] px-6 py-5">
            <div>
              <h2 className="text-[14px] font-semibold tracking-tight">Atividade recente</h2>
              <p className="mt-1 text-[12px] text-[#929a92]">Comandas de demonstração</p>
            </div>
            <Badge variant="secondary" className="rounded-full text-[10px]">Local</Badge>
          </div>
          <div className="flex-1 px-6">
            {orders.slice(0, 5).map((order) => (
              <div key={order.id} className="flex items-center justify-between gap-3 border-b border-[#f1f2f0] py-4 last:border-0">
                <div>
                  <p className="text-[12px] font-medium text-[#444d44]">
                    {demoTables.find((table) => table.id === order.tableId)?.name ?? "Mesa"}
                  </p>
                  <p className="mt-1 text-[11px] text-[#a3aaa3]">
                    {order.status === "open" ? "Comanda em andamento" : "Comanda finalizada"}
                  </p>
                </div>
                <span className="text-[12px] font-semibold tabular-nums text-[#4b584c]">
                  {formatMoney(orderTotalCents(order))}
                </span>
              </div>
            ))}
            {orders.length === 0 && <p className="py-12 text-center text-xs text-[#9ba19b]">Nenhuma atividade ainda.</p>}
          </div>
          <div className="border-t border-[#f0f1ef] px-6 py-4">
            <Button asChild variant="ghost" className="w-full justify-between text-xs text-[#657b65]">
              <Link to="/orders">
                Explorar comandas
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          </div>
        </section>
      </div>
    </>
  )
}
