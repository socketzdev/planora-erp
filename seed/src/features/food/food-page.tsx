import { useState } from "react"
import { ArrowRight, Check, Clock3, Plus, Search, ShoppingBag, Table2, Users } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { PageHeading } from "@/app/page-heading"
import {
  currency,
  demoCustomers,
  demoOrders,
  demoProducts,
  initialTables,
  type FoodTable,
  type Screen,
} from "@/lib/planora"

const statusStyle: Record<FoodTable["status"], string> = {
  Livre: "border-[#e6ede6] bg-[#f0f8f0] text-[#3d8347]",
  Ocupada: "border-[#f0e8da] bg-[#fff8ec] text-[#9b712e]",
  Reservada: "border-[#e8e9f0] bg-[#f3f3fb] text-[#6e719e]",
}

export function FoodPage({ screen }: { screen: Extract<Screen, "tables" | "orders" | "products" | "customers" | "reports"> }) {
  const [tables, setTables] = useState<FoodTable[]>(initialTables)
  const [selectedTable, setSelectedTable] = useState<FoodTable | null>(null)
  const [query, setQuery] = useState("")

  const updateTable = (status: FoodTable["status"]) => {
    if (!selectedTable) return
    setTables((all) => all.map((table) => table.number === selectedTable.number ? { ...table, status, total: status === "Livre" ? undefined : table.total } : table))
    setSelectedTable(null)
  }

  const titles = {
    tables: ["Atendimento / Mesas", "Gestão de mesas", "Acompanhe as mesas e mantenha a operação fluindo."],
    orders: ["Atendimento / Pedidos", "Pedidos", "Visualize o andamento dos pedidos em um só lugar."],
    products: ["Catálogo / Produtos", "Produtos", "Seu cardápio organizado, de ponta a ponta."],
    customers: ["Relacionamento / Clientes", "Clientes", "Conheça quem faz parte do seu negócio."],
    reports: ["Análises / Relatórios", "Relatórios", "Indicadores para decisões mais inteligentes."],
  } as const
  const [eyebrow, title, description] = titles[screen]

  return (
    <>
      <PageHeading
        eyebrow={eyebrow}
        title={title}
        description={description}
        action={screen === "tables" ? <Button className="rounded-xl bg-[#1d251f] text-white hover:bg-[#303b32]" onClick={() => {
          const free = tables.find((table) => table.status === "Livre")
          if (free) setSelectedTable(free)
        }}><Plus className="mr-2 size-4" />Abrir mesa</Button> : undefined}
      />
      {screen === "tables" && (
        <>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-neutral-100 bg-white px-5 py-4">
            <div className="flex flex-wrap items-center gap-5 text-[12px]">
              {(["Livre", "Ocupada", "Reservada"] as const).map((status) => (
                <span key={status} className="flex items-center gap-2 text-muted-foreground"><span className={["size-2 rounded-full", status === "Livre" ? "bg-[#77b67a]" : status === "Ocupada" ? "bg-[#e8b568]" : "bg-[#a0a3d8]"].join(" ")} />{status} <strong className="text-foreground">{tables.filter((table) => table.status === status).length}</strong></span>
              ))}
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground"><Table2 className="size-4" />{tables.length} mesas cadastradas</div>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
            {tables.map((table) => (
              <button key={table.number} type="button" onClick={() => setSelectedTable(table)} className="group rounded-[20px] border border-neutral-100 bg-white p-5 text-left transition-all hover:-translate-y-0.5 hover:border-neutral-200 hover:shadow-[0_8px_35px_rgba(18,28,22,0.04)]">
                <div className="flex items-center justify-between"><div className="flex size-10 items-center justify-center rounded-[13px] bg-[#f6f8f6]"><Table2 className="size-5 text-neutral-600" strokeWidth={1.5} /></div><span className={["rounded-full border px-2 py-1 text-[10px] font-medium", statusStyle[table.status]].join(" ")}>{table.status}</span></div>
                <p className="mt-6 text-[18px] font-semibold tracking-tight">Mesa {String(table.number).padStart(2, "0")}</p>
                <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground"><Users className="size-3" />{table.seats} lugares</p>
                <div className="mt-5 flex items-center justify-between border-t border-neutral-100 pt-3 text-[12px]"><span className="text-muted-foreground">{table.total ? currency(table.total) : "Sem consumo"}</span><ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-1" /></div>
              </button>
            ))}
          </div>
          <Dialog open={selectedTable !== null} onOpenChange={(open) => { if (!open) setSelectedTable(null) }}>
            <DialogContent className="rounded-[22px] sm:max-w-md">
              <DialogHeader><DialogTitle className="text-xl">Mesa {selectedTable ? String(selectedTable.number).padStart(2, "0") : ""}</DialogTitle><DialogDescription>Protótipo local. Alterações não são salvas no servidor.</DialogDescription></DialogHeader>
              <div className="flex items-center justify-between rounded-xl border border-neutral-100 bg-[#fafafa] p-4"><span className="text-sm">Situação atual</span><Badge variant="outline">{selectedTable?.status}</Badge></div>
              <DialogFooter className="gap-2 sm:justify-between">
                <Button variant="outline" className="rounded-xl" onClick={() => updateTable("Livre")}>Liberar mesa</Button>
                <Button variant="outline" className="rounded-xl" onClick={() => updateTable("Reservada")}>Reservar</Button>
                <Button className="rounded-xl bg-[#1d251f] text-white" onClick={() => updateTable("Ocupada")}>Ocupar</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
      {screen === "orders" && (
        <Card className="planora-card rounded-[22px] border-neutral-100 shadow-none"><CardContent className="p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5"><h2 className="text-sm font-semibold">Todos os pedidos</h2><Badge variant="secondary">{demoOrders.length} pedidos demonstrativos</Badge></div>
          <div className="divide-y divide-neutral-100">{demoOrders.map((order) => (
            <div key={order.code} className="flex flex-wrap items-center gap-4 px-5 py-5"><div className="flex size-10 items-center justify-center rounded-xl bg-[#f7f8f7]"><ShoppingBag className="size-[18px] text-neutral-600" /></div><div className="min-w-[130px] flex-1"><p className="text-[13px] font-semibold">{order.code} <span className="ml-2 font-normal text-muted-foreground">{order.customer}</span></p><p className="mt-1 text-[12px] text-muted-foreground">{order.summary}</p></div><Badge variant="outline" className="rounded-full">{order.status}</Badge><strong className="ml-auto text-[13px]">{currency(order.total)}</strong></div>
          ))}</div>
        </CardContent></Card>
      )}
      {screen === "products" && (
        <Card className="planora-card overflow-hidden rounded-[22px] border-neutral-100 shadow-none">
          <CardContent className="p-0"><div className="flex flex-wrap items-center justify-between gap-4 p-5"><h2 className="text-sm font-semibold">Catálogo de produtos</h2><div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"/><Input aria-label="Buscar produto" className="h-9 rounded-xl pl-9" placeholder="Buscar produto..." value={query} onChange={(event) => setQuery(event.target.value)} /></div></div>
            <div className="divide-y divide-neutral-100">{demoProducts.filter((product) => product.name.toLowerCase().includes(query.toLowerCase())).map((product) => (
              <div key={product.name} className="flex items-center gap-4 px-5 py-4"><div className="flex size-10 items-center justify-center rounded-xl bg-[#f3f6f3]"><ShoppingBag className="size-4 text-[#5c9364]"/></div><div className="flex-1"><p className="text-[13px] font-semibold">{product.name}</p><p className="mt-1 text-[11px] text-muted-foreground">{product.category}</p></div><Badge variant={product.available ? "secondary" : "outline"}>{product.available ? "Disponível" : "Indisponível"}</Badge><span className="min-w-20 text-right text-[13px] font-semibold">{currency(product.price)}</span></div>
            ))}{demoProducts.filter((product) => product.name.toLowerCase().includes(query.toLowerCase())).length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">Nenhum produto encontrado.</p>}</div>
          </CardContent>
        </Card>
      )}
      {screen === "customers" && (
        <Card className="planora-card rounded-[22px] border-neutral-100 shadow-none"><CardContent className="p-0"><div className="border-b border-neutral-100 p-5 text-sm font-semibold">Seus clientes</div>{demoCustomers.map((customer) => <div key={customer.name} className="flex flex-wrap items-center gap-4 border-b border-neutral-100 px-5 py-4 last:border-0"><div className="flex size-10 items-center justify-center rounded-full bg-[#f1f4f1] text-xs font-semibold">{customer.initials}</div><div className="flex-1"><p className="text-[13px] font-semibold">{customer.name}</p><p className="mt-1 text-[11px] text-muted-foreground">{customer.phone}</p></div><span className="text-xs text-muted-foreground">{customer.orders} pedidos</span></div>)}</CardContent></Card>
      )}
      {screen === "reports" && (
        <div className="grid gap-4 sm:grid-cols-3">
          {[{label:"Vendas no período",value:"R$ 26.470,80",icon:ShoppingBag},{label:"Pedidos recebidos",value:"462",icon:Clock3},{label:"Pedidos finalizados",value:"421",icon:Check}].map(({label,value,icon:Icon}) => <Card key={label} className="planora-card rounded-[20px] border-neutral-100 shadow-none"><CardContent className="p-6"><Icon className="size-5 text-[#5c9364]"/><p className="mt-5 text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold tracking-tight">{value}</p><p className="mt-3 text-[11px] text-muted-foreground">Valores ilustrativos</p></CardContent></Card>)}
        </div>
      )}
    </>
  )
}
