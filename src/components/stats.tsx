import type { AdminOverview } from "@/lib/auth-client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Building2, CheckCircle2, CircleMinus, PlusCircle } from "lucide-react"

export function DashboardStats({ summary }: { summary: AdminOverview["summary"] }) {
  const cards = [
    { label: "Empresas cadastradas", value: summary.totalCompanies, note: summary.notConfiguredCompanies + " ainda sem operação configurada", icon: Building2 },
    { label: "Empresas ativas", value: summary.activeCompanies, note: "Cadastro habilitado", icon: CheckCircle2 },
    { label: "Empresas inativas", value: summary.inactiveCompanies, note: "Cadastros inativos", icon: CircleMinus },
    { label: "Novas neste mês", value: summary.newThisMonth, note: "Cadastros do mês", icon: PlusCircle },
  ]
  return (
    <>
      {cards.map(({ label, value, note, icon: Icon }, index) => (
        <Card key={label} className="gap-0 rounded-xl border-border/80 bg-card py-0 shadow-none">
          <CardHeader className="flex flex-row items-start justify-between gap-3 px-5 pb-0 pt-5">
            <CardTitle className="text-[12px] font-normal text-muted-foreground">{label}</CardTitle>
            <Icon className="size-4 text-muted-foreground" strokeWidth={1.8} />
          </CardHeader>
          <CardContent className="px-5 pb-5 pt-3">
            <p className="text-[29px] font-semibold leading-none tracking-[-.055em] tabular-nums">{value.toLocaleString("pt-BR")}</p>
            <div className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
              {index === 1 && <Badge variant="outline" className="border-[#cee9d7] bg-[#f1faf4] px-1.5 py-0 text-[#13794e]">Ativas</Badge>}
              <span>{note}</span>
            </div>
          </CardContent>
        </Card>
      ))}
    </>
  )
}
