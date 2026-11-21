import { Activity, ArrowUpRight, BarChart3, Building2, Download, TrendingUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { AdminOverview } from "@/lib/auth-client"

const number = new Intl.NumberFormat("pt-BR")
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" })

function eventName(event: string) {
  const labels: Record<string, string> = {
    "admin.company_created": "Empresa cadastrada",
    "admin.company_updated": "Cadastro atualizado",
    "admin.company_status_changed": "Status atualizado",
    "admin.company_workspace_provisioned": "Ambiente técnico preparado",
  }
  return labels[event] ?? "Atividade administrativa"
}

export function ReportsPage({
  data, loading, error, onRefresh, onCompanies,
}: {
  data: AdminOverview | null
  loading: boolean
  error: string
  onRefresh: () => void
  onCompanies: () => void
}) {
  const summary = data?.summary
  const trend = data?.trend ?? []
  const activity = data?.activity ?? []
  const maxMonthly = Math.max(1, ...trend.map(item => item.newCompanies))
  const stats = [
    { label: "Empresas cadastradas", value: summary?.totalCompanies ?? 0, icon: Building2 },
    { label: "Empresas ativas", value: summary?.activeCompanies ?? 0, icon: Activity },
    { label: "Novas neste mês", value: summary?.newThisMonth ?? 0, icon: TrendingUp },
    { label: "Empresas inativas", value: summary?.inactiveCompanies ?? 0, icon: BarChart3 },
  ]

  return (
    <section className="space-y-5" aria-labelledby="planora-reports-title" data-planora-reports data-planora-ios-page="reports">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 id="planora-reports-title" className="text-[22px] font-semibold tracking-tight">Relatórios</h1>
          <p className="mt-1 text-[12px] text-muted-foreground">Indicadores reais do cadastro e da atividade administrativa.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onRefresh} disabled={loading}>
            Atualizar
          </Button>
          <Button asChild size="sm" variant="outline">
            <a href="/api/admin/companies/export.csv" download="planora-empresas.csv">
              <Download className="size-4" aria-hidden="true" /> Exportar CSV
            </a>
          </Button>
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-xs text-destructive">
        {data ? "Não foi possível atualizar. Exibindo a última consulta: " : ""}{error}
      </p>}
      {!data ? (
        <Card className="rounded-xl border-border shadow-none">
          <CardContent className="space-y-3 py-8 text-center">
            <p role="status" className="text-sm text-muted-foreground">
              {loading ? "Carregando relatórios..." : "Os indicadores não estão disponíveis."}
            </p>
            {!loading && <Button variant="outline" onClick={onRefresh}>Tentar novamente</Button>}
          </CardContent>
        </Card>
      ) : (
        <>
          <div data-planora-ios-kpis="true" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {stats.map(({ label, value, icon: Icon }) => (
              <Card key={label} className="gap-1 rounded-xl border-border py-4 shadow-none">
                <CardContent className="flex items-start justify-between gap-2 px-4">
                  <div className="min-w-0">
                    <p className="text-[11px] text-muted-foreground">{label}</p>
                    <p className="mt-2 text-[24px] font-semibold tracking-tight tabular-nums">{number.format(value)}</p>
                  </div>
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#edf7ef] text-[#207e4d]">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-[1.15fr_.85fr]">
            <Card className="rounded-xl border-border shadow-none">
              <CardHeader className="pb-1">
                <CardTitle className="text-[14px] font-semibold">Novos cadastros por mês</CardTitle>
                <p className="text-[11px] text-muted-foreground">Contagem de empresas, sem valores financeiros estimados.</p>
              </CardHeader>
              <CardContent>
                {trend.length ? (
                  <div className="space-y-3">
                    {trend.map((month, index) => (
                      <div key={month.month || index} className="grid grid-cols-[68px_minmax(0,1fr)_32px] items-center gap-3 text-[11px]">
                        <span className="truncate text-muted-foreground">{month.label}</span>
                        <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                          <div className="h-full rounded-full bg-gradient-to-r from-[#82cda1] to-[#258d57]"
                            style={{ width: `${Math.max(0, Math.min(100, month.newCompanies / maxMonthly * 100))}%` }} />
                        </div>
                        <span className="text-right font-semibold tabular-nums">{number.format(month.newCompanies)}</span>
                      </div>
                    ))}
                  </div>
                ) : <p className="text-[12px] text-muted-foreground">Ainda não há dados mensais.</p>}
              </CardContent>
            </Card>
            <Card className="rounded-xl border-border shadow-none">
              <CardHeader className="pb-1">
                <CardTitle className="text-[14px] font-semibold">Atividade recente</CardTitle>
                <p className="text-[11px] text-muted-foreground">Eventos auditados no servidor.</p>
              </CardHeader>
              <CardContent>
                {activity.length ? (
                  <ol className="space-y-3">
                    {activity.slice(0, 6).map(item => (
                      <li key={item.id} className="flex items-start gap-3 border-b border-border/60 pb-2 last:border-0 last:pb-0">
                        <span className="mt-1 size-2 shrink-0 rounded-full bg-[#85bf98]" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-[12px] font-medium">{eventName(item.event)}</p>
                          <p className="truncate text-[11px] text-muted-foreground">{item.companyName || "Empresa"}</p>
                          <time dateTime={new Date(item.createdAt).toISOString()}
                            className="text-[10px] text-muted-foreground">
                            {dateTime.format(new Date(item.createdAt))}
                          </time>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : <p className="text-[12px] text-muted-foreground">Nenhuma atividade registrada.</p>}
              </CardContent>
            </Card>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e0eee4] bg-[#f9fdfa] px-4 py-3">
            <p className="text-[11px] text-[#416750]">
              Este relatório apresenta dados administrativos. Faturamento, cobranças e assinaturas ainda não estão integrados.
            </p>
            <Button variant="ghost" size="sm" onClick={onCompanies} className="gap-1 text-[#176b47] hover:text-[#095a37]">
              Ver empresas <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </>
      )}
    </section>
  )
}
