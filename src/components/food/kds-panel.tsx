// Kitchen display: open tickets oldest-first, items grouped by print
// station, with the server-computed elapsed and status ages. Ready tickets
// stay visible awaiting pickup; cancelled/delivered orders leave the screen.
// Status advances confirmed → preparing → ready with the same endpoints as
// the owner order list.
import { useCallback, useEffect, useState } from "react"
import { AlertCircle, ChefHat, Clock3, Printer, RefreshCw } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { brl, foodClient, stationLabel, type FoodKds, type FoodKdsTicket, type FoodPrintStation } from "@/lib/api/food"
import { FoodEmptyArtwork } from "./food-artwork"

function elapsed(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return minutes + " min"
  return Math.floor(minutes / 60) + "h " + String(minutes % 60).padStart(2, "0") + "min"
}

const statusLabel: Record<FoodKdsTicket["status"], string> = {
  confirmed: "Confirmado", preparing: "Preparando", ready: "Pronto",
}
const nextStatus: Record<FoodKdsTicket["status"], FoodKdsTicket["status"] | null> = {
  confirmed: "preparing", preparing: "ready", ready: null,
}
const nextLabel: Record<string, string> = { preparing: "Iniciar preparo", ready: "Marcar pronto" }

type Props = { companyId: string; disabled: boolean; onChanged: () => Promise<void> }
export function FoodKdsPanel({ companyId, disabled, onChanged }: Props) {
  const [station, setStation] = useState<"all" | FoodPrintStation>("all")
  const [data, setData] = useState<FoodKds | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [clock, setClock] = useState(() => Date.now())

  const refresh = useCallback(async () => {
    try {
      const result = await foodClient.kds(companyId, station)
      setData(result.kds)
      setError("")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível carregar a cozinha.")
    } finally {
      setLoading(false)
    }
  }, [companyId, station])
  useEffect(() => { setLoading(true); void refresh() }, [refresh])
  useEffect(() => {
    const id = window.setInterval(() => setClock(Date.now()), 30000)
    return () => window.clearInterval(id)
  }, [])

  async function advance(ticket: FoodKdsTicket) {
    const next = nextStatus[ticket.status]
    if (!next || busy) return
    setBusy(true)
    setError("")
    try {
      await foodClient.status(companyId, ticket.id, next)
      await refresh()
      await onChanged()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível avançar o pedido.")
    } finally {
      setBusy(false)
    }
  }

  const kitchen = data?.tickets.filter(ticket => ticket.items.some(item => item.station === "kitchen")) ?? []
  const bar = data?.tickets.filter(ticket => ticket.items.some(item => item.station === "bar")) ?? []
  const groups = station === "all"
    ? [{ station: "kitchen" as const, tickets: kitchen }, { station: "bar" as const, tickets: bar }]
    : [{ station: station as FoodPrintStation, tickets: data?.tickets ?? [] }]

  return <div className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-[15px] font-semibold">
        <ChefHat aria-hidden="true" className="size-4 text-primary" /> Cozinha
      </h2>
      <div className="flex items-center gap-2">
        <Select value={station} onValueChange={value => setStation(value as "all" | FoodPrintStation)}>
          <SelectTrigger aria-label="Estação da cozinha" className="h-9 w-36 rounded-lg text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as estações</SelectItem>
            <SelectItem value="kitchen">Cozinha</SelectItem>
            <SelectItem value="bar">Bar</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" className="h-9 rounded-lg" aria-label="Atualizar cozinha"
          disabled={loading} onClick={() => void refresh()}>
          <RefreshCw aria-hidden="true" className={"size-3.5 " + (loading ? "animate-spin" : "")} />
          Atualizar
        </Button>
      </div>
    </div>
    {error && <p role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-red-800">
      <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{error}
    </p>}
    {loading && !data ? <p role="status" className="py-8 text-sm text-muted-foreground">Carregando pedidos da cozinha...</p>
      : !data || data.tickets.length === 0 ? <Card className="rounded-2xl border-dashed bg-white shadow-none">
        <CardContent className="p-2">
          <FoodEmptyArtwork kind="orders" heading="Nenhum pedido na cozinha" description="Os pedidos confirmados aparecerão aqui, do mais antigo ao mais recente." />
        </CardContent>
      </Card> : groups.filter(group => group.tickets.length > 0).map(group => <section key={group.station} aria-label={"Pedidos da " + stationLabel[group.station]} className="space-y-3">
        <h3 className="text-[13px] font-semibold text-muted-foreground">{stationLabel[group.station]}</h3>
        <div className="grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {group.tickets.map(ticket => <Card key={ticket.id} data-food-kds-ticket={ticket.status}
            className={"gap-0 rounded-2xl border-border/80 bg-card py-0 shadow-none " + (ticket.status === "ready" ? "border-emerald-300" : "")}>
            <CardHeader className="flex flex-row items-start justify-between gap-2 px-4 pb-2 pt-4">
              <div className="min-w-0">
                <CardTitle className="text-[14px] font-semibold">
                  {ticket.channel === "table" ? "Mesa " + (ticket.tableNumber ?? "?")
                    : ticket.channel === "counter" ? "Balcão" : "Entrega"} · {ticket.customerName}
                </CardTitle>
                <p className="mt-1 flex items-center gap-1 text-[11px] tabular-nums text-muted-foreground">
                  <Clock3 aria-hidden="true" className="size-3" />
                  {elapsed(Math.floor((clock - ticket.createdAt) / 1000))} · {statusLabel[ticket.status]} há {elapsed(Math.floor((clock - ticket.updatedAt) / 1000))}
                </p>
              </div>
              <Badge variant={ticket.status === "ready" ? "success" : "secondary"}>{statusLabel[ticket.status]}</Badge>
            </CardHeader>
            <CardContent className="space-y-3 px-4 pb-4">
              {ticket.printPending && <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-800">
                <Printer aria-hidden="true" className="size-3.5" /> Aguardando impressão
              </p>}
              <ul className="divide-y divide-border/60">
                {ticket.items.filter(item => station === "all" || item.station === station).map(item =>
                  <li key={item.position} className="flex items-start justify-between gap-2 py-2 text-[13px]">
                    <span className="min-w-0">
                      <span className="font-semibold">{item.quantity}× </span>{item.name}
                      {item.note && <span className="block break-words text-[11px] text-muted-foreground">{item.note}</span>}
                    </span>
                    {station === "all" && <Badge variant="outline" className="shrink-0 text-[10px]">{stationLabel[item.station]}</Badge>}
                  </li>)}
              </ul>
              <div className="flex items-center justify-between border-t border-border/60 pt-3">
                <span className="text-[12px] font-semibold tabular-nums">{brl(ticket.totalCents)}</span>
                {nextStatus[ticket.status] && <Button size="sm" disabled={disabled || busy}
                  onClick={() => void advance(ticket)}>{nextLabel[nextStatus[ticket.status] as string]}</Button>}
                {ticket.status === "ready" && <span className="text-[11px] font-medium text-emerald-700">Aguardando retirada</span>}
              </div>
            </CardContent>
          </Card>)}
        </div>
      </section>)}
  </div>
}
