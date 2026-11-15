import { Building2, Clock3, MoveUpRight } from "lucide-react"
import type { AdminOverview } from "@/lib/auth-client"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

const dates = new Intl.DateTimeFormat("pt-BR", {day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"})
export function SupportActivity({ companies }: { companies: AdminOverview["companies"] }) {
  const recent = companies.slice(0,4)
  return (
    <Card className="min-w-0 gap-0 rounded-xl border-border/80 bg-card py-0 shadow-none sm:col-span-2">
      <CardHeader className="px-5 pb-0 pt-5">
        <CardTitle className="text-[14px] font-semibold">Atividade recente</CardTitle>
        <CardDescription className="mt-1.5 text-[12px]">Últimos cadastros no ecossistema.</CardDescription>
      </CardHeader>
      <CardContent className="px-5 pb-5 pt-3">
        {recent.length===0 ? (
          <div className="flex min-h-[120px] flex-col items-center justify-center gap-2 text-center text-[12px] text-muted-foreground">
            <Clock3 className="size-5" />
            Os eventos aparecerão após o primeiro cadastro.
          </div>
        ) : <div className="divide-y divide-border/70">
          {recent.map(c=><div className="flex items-center gap-3 py-3" key={c.id}>
            <div className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border/80 bg-muted/20 text-[#168451]">
              <Building2 className="size-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] font-medium">{c.name}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">Empresa cadastrada · Planora Food</p>
            </div>
            <span className="hidden shrink-0 text-[10px] text-muted-foreground sm:block">{dates.format(c.createdAt)}</span>
            <MoveUpRight className="size-3.5 shrink-0 text-muted-foreground" />
          </div>)}
        </div>}
      </CardContent>
    </Card>
  )
}
