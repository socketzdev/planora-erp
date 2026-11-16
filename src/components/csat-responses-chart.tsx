import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import type { AdminOverview } from "@/lib/auth-client"

const config = { newCompanies: { label: "Novas empresas", color: "#168451" } } satisfies ChartConfig
export function CsatResponsesChart({ trend, total }: {
  trend: AdminOverview["trend"]
  total: number
}) {
  const points=trend.slice(-8)
  return (
    <Card className="min-w-0 gap-0 rounded-xl border-border/80 bg-card py-0 shadow-none">
      <CardHeader className="px-5 pb-0 pt-5">
        <CardTitle className="text-[14px] font-semibold">Novos cadastros</CardTitle>
        <CardDescription className="mt-1.5 text-[12px]">Empresas adicionadas por mês.</CardDescription>
      </CardHeader>
      <CardContent className="px-4 pb-5 pt-6">
        {total > 0 ? (
          <ChartContainer config={config} className="h-[228px] w-full">
            <BarChart data={points} margin={{ left: -25, right: 0, top: 5, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5" />
              <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} />
              <YAxis width={27} allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="newCompanies" fill="#168451" radius={[3,3,0,0]} maxBarSize={32} />
            </BarChart>
          </ChartContainer>
        ) : (
          <div className="flex h-[228px] items-center justify-center rounded-md border border-dashed text-[12px] text-muted-foreground">Sem cadastros registrados</div>
        )}
      </CardContent>
    </Card>
  )
}
