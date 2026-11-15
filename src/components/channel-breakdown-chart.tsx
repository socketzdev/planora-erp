import { Cell, Pie, PieChart } from "recharts"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import type { AdminOverview } from "@/lib/auth-client"

const config = {
  value: { label: "Empresas", color: "var(--chart-1)" },
  ativas: { label: "Ativas", color: "#168451" },
  inativas: { label: "Inativas", color: "#dce6df" },
} satisfies ChartConfig

export function ChannelBreakdownChart({ summary }: { summary: AdminOverview["summary"] }) {
  const points = [
    { name: "Ativas", key: "ativas", value: summary.activeCompanies, fill: "#168451" },
    { name: "Inativas", key: "inativas", value: summary.inactiveCompanies, fill: "#dce6df" },
  ]
  const total = summary.totalCompanies
  const activePercent = total ? Math.round(summary.activeCompanies / total * 100) : 0
  return (
    <Card className="min-w-0 gap-0 rounded-xl border-border/80 bg-card py-0 shadow-none">
      <CardHeader className="px-5 pb-0 pt-5">
        <CardTitle className="text-[14px] font-semibold">Situação das empresas</CardTitle>
        <CardDescription className="mt-1.5 text-[12px]">Distribuição dos cadastros ativos.</CardDescription>
      </CardHeader>
      <CardContent className="px-5 pb-5 pt-3">
        <div className="relative">
          {total ? (
            <ChartContainer config={config} className="h-[173px] w-full">
              <PieChart>
                <ChartTooltip content={<ChartTooltipContent />} />
                <Pie data={points} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={51} outerRadius={71}
                  stroke="white" strokeWidth={3}>
                  {points.map(item=><Cell key={item.key} fill={item.fill} />)}
                </Pie>
              </PieChart>
            </ChartContainer>
          ) : (
            <div className="flex h-[173px] items-center justify-center">
              <div className="flex size-[135px] items-center justify-center rounded-full border-[20px] border-muted/80 text-[12px] text-muted-foreground">Sem dados</div>
            </div>
          )}
          {total > 0 && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <strong className="text-[22px] leading-none font-semibold tabular-nums">{activePercent}%</strong>
              <span className="mt-1 text-[10px] text-muted-foreground">ativas</span>
            </div>
          )}
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
          <span className="flex items-center gap-2 text-muted-foreground"><span className="size-2 rounded-full bg-[#168451]" />Ativas</span>
          <span className="font-medium tabular-nums">{summary.activeCompanies}</span>
          <span className="ml-auto flex items-center gap-2 text-muted-foreground"><span className="size-2 rounded-full bg-[#dce6df]" />Inativas</span>
          <span className="font-medium tabular-nums">{summary.inactiveCompanies}</span>
        </div>
      </CardContent>
    </Card>
  )
}
