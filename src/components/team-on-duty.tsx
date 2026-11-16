import { Building2, CheckCircle2, Store } from "lucide-react"
import type { AdminOverview } from "@/lib/auth-client"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { Button } from "@/components/ui/button"

export function TeamOnDuty({ summary, onCompanies }: {
  summary: AdminOverview["summary"]
  onCompanies: () => void
}) {
  const percent = summary.totalCompanies ? Math.round(summary.activeCompanies / summary.totalCompanies * 100) : 0
  return (
    <Card className="min-w-0 gap-0 rounded-xl border-border/80 bg-card py-0 shadow-none">
      <CardHeader className="flex flex-row items-start justify-between gap-3 px-5 pb-0 pt-5">
        <div>
          <CardTitle className="text-[14px] font-semibold">Plataformas</CardTitle>
          <CardDescription className="mt-1.5 text-[12px]">Produtos disponíveis na Planora.</CardDescription>
        </div>
        <Badge variant="outline" className="border-[#d6e7db] bg-[#f6faf7] text-[10px] text-[#277a50]">
          1 produto
        </Badge>
      </CardHeader>
      <CardContent className="px-5 pb-5 pt-5">
        <div className="flex items-center gap-3 rounded-lg border border-border/80 bg-muted/30 p-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#e4f4e9] text-[#157a4c]">
            <Store className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12px] font-semibold">Planora Food</span>
            <span className="mt-1 block text-[11px] text-muted-foreground">Restaurantes e delivery</span>
          </span>
          <CheckCircle2 className="size-4 shrink-0 text-[#168451]" />
        </div>
        <div className="mt-5 flex items-center justify-between text-[12px]">
          <span className="text-muted-foreground">Empresas ativas</span>
          <span className="font-medium tabular-nums">{summary.activeCompanies} / {summary.totalCompanies}</span>
        </div>
        <Progress value={percent} className="mt-2.5 h-1.5" />
        <div className="mt-4 flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground">{percent}% em operação</span>
          <Button variant="ghost" size="sm" className="h-7 px-1 text-[11px] text-[#168451]" onClick={onCompanies}>
            <Building2 className="size-3.5" /> Empresas
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
