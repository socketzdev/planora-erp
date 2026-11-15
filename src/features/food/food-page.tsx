import { useMemo, useState } from "react"
import { Armchair, ChevronRight, LayoutGrid, Users } from "lucide-react"

import { Button } from "@/components/ui/button"
import { PageHeading } from "@/components/shared/page-heading"
import { useDemoStore } from "@/lib/demo-store"
import type { DiningTable } from "@/lib/domain"
import { demoTables } from "@/lib/fixtures"
import { formatMoney, orderTotalCents } from "@/lib/format"
import { OrderSheet } from "@/features/food/order-sheet"

type TableFilter = "all" | "available" | "occupied"

export function FoodPage() {
  const orders = useDemoStore((state) => state.orders)
  const [filter, setFilter] = useState<TableFilter>("all")
  const [selectedTable, setSelectedTable] = useState<DiningTable | null>(null)
  const activeOrders = useMemo(() => orders.filter((order) => order.status === "open"), [orders])
  const activeByTable = useMemo(
    () => new Map(activeOrders.map((order) => [order.tableId, order])),
    [activeOrders],
  )
  const tables = demoTables.filter((table) => {
    const occupied = activeByTable.has(table.id)
    return filter === "all" || (filter === "occupied" ? occupied : !occupied)
  })

  return (
    <>
      <PageHeading
        eyebrow="Planora Food / Atendimento"
        title="Mesas"
        description="Um ambiente ágil para registrar pedidos no navegador. Toque em uma mesa para abrir sua comanda demonstrativa."
      />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          { label: "Total de mesas", value: demoTables.length },
          { label: "Disponíveis", value: demoTables.length - activeByTable.size },
          { label: "Ocupadas", value: activeByTable.size },
        ].map((stat) => (
          <div key={stat.label} className="planora-surface rounded-2xl p-4 sm:p-5">
            <p className="mb-2 text-[11px] text-[#939c93]">{stat.label}</p>
            <p className="text-[24px] font-semibold tracking-tight tabular-nums text-[#3e473e]">{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="planora-surface rounded-[22px] p-5 sm:p-6">
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-[14px] font-semibold">
              <LayoutGrid className="size-4 text-[#82a681]" /> Salão principal
            </h2>
            <p className="mt-1 text-[11px] text-[#9ca49c]">12 mesas de exemplo · sem sincronização entre dispositivos</p>
          </div>
          <div className="flex flex-wrap gap-1 rounded-xl bg-[#f6f7f5] p-1">
            {([
              ["all", "Todas"],
              ["available", "Disponíveis"],
              ["occupied", "Ocupadas"],
            ] as const).map(([value, label]) => (
              <Button
                key={value}
                variant={filter === value ? "secondary" : "ghost"}
                size="sm"
                className={`h-8 rounded-lg px-3 text-[11px] ${filter === value ? "bg-white shadow-sm" : "text-[#899189]"}`}
                onClick={() => setFilter(value)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {tables.map((table) => {
            const order = activeByTable.get(table.id)
            const occupied = Boolean(order)
            return (
              <button
                key={table.id}
                type="button"
                onClick={() => setSelectedTable(table)}
                className="planora-tile flex min-h-[156px] flex-col justify-between rounded-[18px] border border-[#ecefec] bg-white p-5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#91bd8a]"
                aria-label={`${table.name}, ${occupied ? "ocupada" : "disponível"}, abrir comanda`}
              >
                <div className="flex items-start justify-between">
                  <span className={`flex size-10 items-center justify-center rounded-[14px] ${occupied ? "bg-[#eaf6e7] text-[#659b64]" : "bg-[#f5f7f5] text-[#a3ada3]"}`}>
                    <Armchair className="size-[19px]" strokeWidth={1.7} />
                  </span>
                  <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ${occupied ? "bg-[#eef7ed] text-[#648e62]" : "bg-[#f5f6f4] text-[#99a199]"}`}>
                    <span className={`size-1.5 rounded-full ${occupied ? "bg-[#83b780]" : "bg-[#c7cdc7]"}`} />
                    {occupied ? "Ocupada" : "Disponível"}
                  </span>
                </div>
                <div className="mt-6 flex items-end justify-between gap-2">
                  <div>
                    <p className="text-[13px] font-semibold text-[#3f463f]">{table.name}</p>
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-[#9ba39b]">
                      <Users className="size-3" /> {table.seats} lugares
                      {order ? ` · ${formatMoney(orderTotalCents(order))}` : ""}
                    </p>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-[#b5bcb5]" />
                </div>
              </button>
            )
          })}
        </div>

        {tables.length === 0 && <p className="py-12 text-center text-xs text-[#9ba39b]">Não há mesas neste filtro.</p>}
      </div>
      <OrderSheet table={selectedTable} onClose={() => setSelectedTable(null)} />
    </>
  )
}
