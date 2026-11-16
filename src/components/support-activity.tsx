import { Activity, Building2, Clock3, ShieldCheck } from "lucide-react"
import type { AdminOverview } from "@/lib/auth-client"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

const dates = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC",
})

export function SupportActivity({ activity }: { activity: AdminOverview["activity"] }) {
  const recent = activity.slice(0, 5)
  return (
    <Card className="min-w-0 gap-0 rounded-xl border-border/80 bg-card py-0 shadow-none">
      <CardHeader className="px-5 pb-0 pt-5">
        <CardTitle className="text-[14px] font-semibold">Atividade administrativa</CardTitle>
        <CardDescription className="mt-1.5 text-xs">Cadastros e mudanças reais de status.</CardDescription>
      </CardHeader>
      <CardContent className="px-5 pb-5 pt-3">
        {recent.length === 0 ? (
          <div className="flex min-h-[120px] flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
            <Clock3 className="size-5" />
            Nenhuma alteração registrada até o momento.
          </div>
        ) : <div className="divide-y divide-border/70">
          {recent.map(item => {
            const creation = item.event === "admin.company_created"
            const eventName = creation ? "Empresa cadastrada" :
              item.event === "admin.company_status_changed" ?
                item.details?.status === "active" ? "Cadastro ativado" : "Cadastro desativado" : "Alteração administrativa"
            const Icon = creation ? Building2 : item.details?.status === "active" ? ShieldCheck : Activity
            return (
              <div className="flex items-center gap-3 py-3" key={item.id}>
                <div className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border/80 bg-muted/20 text-[#168451]">
                  <Icon className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium">{item.companyName}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{eventName}</p>
                </div>
                <span className="hidden shrink-0 text-[10px] text-muted-foreground sm:block">{dates.format(item.createdAt)}</span>
              </div>
            )
          })}
        </div>}
      </CardContent>
    </Card>
  )
}
