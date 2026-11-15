import { Minus, Plus, ReceiptText, ShoppingBag, Users } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from "@/components/ui/sheet"
import type { DiningTable } from "@/lib/domain"
import { useDemoStore } from "@/lib/demo-store"
import { demoProducts } from "@/lib/fixtures"
import { formatMoney, orderTotalCents } from "@/lib/format"

export function OrderSheet({
  table,
  onClose,
}: {
  table: DiningTable | null
  onClose: () => void
}) {
  const orders = useDemoStore((state) => state.orders)
  const addItem = useDemoStore((state) => state.addItem)
  const removeItem = useDemoStore((state) => state.removeItem)
  const closeTable = useDemoStore((state) => state.closeTable)
  const order = table
    ? orders.find((entry) => entry.tableId === table.id && entry.status === "open")
    : undefined
  const totalCents = order ? orderTotalCents(order) : 0
  const itemCount = order?.items.reduce((count, item) => count + item.quantity, 0) ?? 0

  const categories = ["Pratos", "Acompanhamentos", "Bebidas"] as const

  return (
    <Sheet open={Boolean(table)} onOpenChange={(open) => { if (!open) onClose() }}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-[490px]">
        <SheetHeader className="shrink-0 border-b border-[#edf0ed] px-6 py-6 text-left">
          <div className="mb-2 flex items-center justify-between gap-3 pr-8">
            <Badge variant="secondary" className="rounded-full text-[10px]">Modo demonstração</Badge>
          </div>
          <SheetTitle className="text-2xl tracking-[-0.04em]">{table?.name ?? "Mesa"}</SheetTitle>
          <SheetDescription className="flex items-center gap-1.5 text-xs">
            <Users className="size-3.5" />
            {table?.seats ?? 0} lugares · {order ? "Em atendimento" : "Disponível"}
          </SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="mb-6 flex items-center justify-between">
            <h3 className="text-[13px] font-semibold">Adicionar itens</h3>
            <span className="text-[11px] text-[#9ba39b]">Catálogo de exemplo</span>
          </div>

          {categories.map((category) => (
            <section key={category} className="mb-7">
              <h4 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9ba49b]">
                {category}
              </h4>
              <div className="space-y-2">
                {demoProducts.filter((product) => product.category === category).map((product) => {
                  const item = order?.items.find((entry) => entry.productId === product.id)
                  return (
                    <div key={product.id} className="flex items-center gap-3 rounded-2xl border border-[#edf0ed] bg-white p-3.5">
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#f5f7f5] text-[#95a995]">
                        <ShoppingBag className="size-4" strokeWidth={1.5} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-semibold text-[#3e463e]">{product.name}</p>
                        <p className="mt-1 text-[11px] text-[#929a92]">{formatMoney(product.priceCents)}</p>
                      </div>
                      {item ? (
                        <div className="flex items-center gap-1">
                          <Button aria-label={`Remover um ${product.name}`} variant="outline" size="icon" className="size-8 rounded-lg" onClick={() => table && removeItem(table.id, product.id)}>
                            <Minus className="size-3.5" />
                          </Button>
                          <span className="w-5 text-center text-xs font-semibold tabular-nums">{item.quantity}</span>
                          <Button aria-label={`Adicionar um ${product.name}`} variant="outline" size="icon" className="size-8 rounded-lg" disabled={item.quantity >= 99} onClick={() => table && addItem(table.id, product.id)}>
                            <Plus className="size-3.5" />
                          </Button>
                        </div>
                      ) : (
                        <Button aria-label={`Adicionar ${product.name}`} size="icon" variant="outline" className="size-8 rounded-lg" onClick={() => table && addItem(table.id, product.id)}>
                          <Plus className="size-4" />
                        </Button>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
        </div>

        <div className="shrink-0 border-t border-[#e9ece8] bg-white px-6 pb-6 pt-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="flex items-center gap-2 text-[12px] text-[#818b81]">
              <ReceiptText className="size-4" />
              {itemCount} {itemCount === 1 ? "item" : "itens"} na comanda
            </span>
            <span className="text-[12px] text-[#9da69d]">Sem cobrança real</span>
          </div>
          <Separator className="my-4" />
          <div className="mb-5 flex items-center justify-between">
            <span className="text-[13px] font-semibold">Total</span>
            <span className="text-[22px] font-semibold tracking-[-0.04em] tabular-nums">{formatMoney(totalCents)}</span>
          </div>
          <Button
            className="h-11 w-full rounded-xl"
            disabled={!order || order.items.length === 0}
            onClick={() => { if (table) { closeTable(table.id); onClose() } }}
          >
            Finalizar comanda de demonstração
          </Button>
          <p className="mt-3 text-center text-[11px] leading-5 text-[#a0a6a0]">
            Pagamentos, estoque e impressora ainda não estão integrados.
          </p>
        </div>
      </SheetContent>
    </Sheet>
  )
}
