import { useState } from "react"
import { ClipboardList } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeading } from "@/components/shared/page-heading"
import { useDemoStore } from "@/lib/demo-store"
import { demoTables } from "@/lib/fixtures"
import { formatMoney, orderTotalCents } from "@/lib/format"

type StatusFilter = "all" | "open" | "closed"

export function OrdersPage() {
  const orders = useDemoStore((state) => state.orders)
  const [filter, setFilter] = useState<StatusFilter>("all")
  const filtered = orders.filter((order) => filter === "all" || order.status === filter)

  return (
    <>
      <PageHeading
        eyebrow="Planora Food / Operação"
        title="Comandas"
        description="Acompanhe os registros criados neste dispositivo. Não há integração com caixa ou impressoras nesta versão."
      />

      <div className="planora-surface overflow-hidden rounded-[22px]">
        <div className="flex flex-col justify-between gap-4 border-b border-[#f0f1ef] px-5 py-5 sm:flex-row sm:items-center sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-[#f4f7f3] text-[#7fa47b]">
              <ClipboardList className="size-5" />
            </span>
            <div>
              <h2 className="text-[13px] font-semibold">Histórico demonstrativo</h2>
              <p className="mt-0.5 text-[11px] text-[#a1a8a1]">{orders.length} comandas</p>
            </div>
          </div>
          <Tabs value={filter} onValueChange={(value) => setFilter(value as StatusFilter)}>
            <TabsList className="rounded-xl">
              <TabsTrigger value="all" className="rounded-lg text-[11px]">Todas</TabsTrigger>
              <TabsTrigger value="open" className="rounded-lg text-[11px]">Abertas</TabsTrigger>
              <TabsTrigger value="closed" className="rounded-lg text-[11px]">Finalizadas</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {filtered.length > 0 ? (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-[#fafbfa]">
                  <TableHead className="pl-6">Mesa</TableHead>
                  <TableHead>Itens</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Data</TableHead>
                  <TableHead className="pr-6 text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((order) => (
                  <TableRow key={order.id} className="h-16">
                    <TableCell className="pl-6 text-[12px] font-semibold">
                      {demoTables.find((table) => table.id === order.tableId)?.name ?? "Mesa removida"}
                    </TableCell>
                    <TableCell className="text-[12px] text-[#8d958d]">
                      {order.items.reduce((sum, item) => sum + item.quantity, 0)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={order.status === "open" ? "secondary" : "outline"} className="rounded-full text-[10px]">
                        {order.status === "open" ? "Aberta" : "Finalizada"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-[11px] text-[#929a92]">
                      {new Date(order.createdAt).toLocaleDateString("pt-BR")}
                    </TableCell>
                    <TableCell className="pr-6 text-right text-[12px] font-semibold tabular-nums">
                      {formatMoney(orderTotalCents(order))}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : <EmptyState title="Nenhuma comanda neste filtro" description="Abra uma mesa, adicione itens e suas comandas aparecerão aqui." />}
      </div>
    </>
  )
}
