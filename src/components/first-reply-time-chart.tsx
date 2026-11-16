import { Line, LineChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import type { AdminOverview } from "@/lib/auth-client"

const config = { newCompanies: { label: "Cadastros", color: "#168451" } } satisfies ChartConfig
export function FirstReplyTimeChart({ trend, total }: {
  trend: AdminOverview["weeklyTrend"]
  total: number
}) {
  const points = trend
  return (
    <Card className="min-w-0 gap-0 rounded-xl border-border/80 bg-card py-0 shadow-none">
      <CardHeader className="px-5 pb-0 pt-5">
        <CardTitle className="text-[14px] font-semibold">Ritmo de cadastros</CardTitle>
        <CardDescription className="mt-1.5 text-[12px]">Novas empresas por semana, nas últimas 7 semanas.</CardDescription>
      </CardHeader>
      <CardContent className="px-4 pb-5 pt-6">
        {total ? (
          <ChartContainer config={config} className="h-[228px] w-full">
            <LineChart data={points} margin={{ left: 0, right: 8, top: 10, bottom: 0 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="3 5"/>
              <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}/>
              <YAxis width={25} allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}/>
              <ChartTooltip content={<ChartTooltipContent />}/>
              <Line dataKey="newCompanies" type="monotone" stroke="#168451" strokeWidth={2.2} dot={{ fill:"#fff",r:3,strokeWidth:2 }} activeDot={{r:5}}/>
            </LineChart>
          </ChartContainer>
        ) : (
          <div className="flex h-[228px] items-center justify-center rounded-md border border-dashed text-[12px] text-muted-foreground">Aguardando novos cadastros</div>
        )}
      </CardContent>
    </Card>
  )
}
