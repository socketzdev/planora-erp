import { useState } from "react"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { AdminOverview } from "@/lib/auth-client"

const config = { total: { label: "Empresas", color: "var(--chart-1)" } } satisfies ChartConfig

export function ConversationVolumeChart({ trend, total }: {
  trend: AdminOverview["trend"]
  total: number
}) {
  const [period, setPeriod] = useState("6")
  const points = trend.slice(-Number(period))
  return (
    <Card className="min-w-0 gap-0 rounded-xl border-border/80 bg-card py-0 shadow-none">
      <CardHeader className="flex flex-row items-start justify-between gap-3 px-5 pb-0 pt-5">
        <div>
          <CardTitle className="text-[14px] font-semibold">Crescimento de empresas</CardTitle>
          <CardDescription className="mt-1.5 text-[12px]">Total acumulado de cadastros no período.</CardDescription>
        </div>
        <Select value={period} onValueChange={setPeriod}>
          <SelectTrigger className="h-8 w-[120px] text-[11px]" aria-label="Período do gráfico">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="6">6 meses</SelectItem>
            <SelectItem value="12">12 meses</SelectItem>
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent className="px-4 pb-4 pt-4 sm:px-5">
        <div className="mb-3 flex items-baseline gap-2">
          <span className="text-[24px] font-semibold tracking-[-.05em] tabular-nums">{total.toLocaleString("pt-BR")}</span>
          <span className="text-[11px] text-muted-foreground">empresas no total</span>
        </div>
        {total > 0 ? (
          <ChartContainer config={config} className="h-[268px] w-full">
            <AreaChart accessibilityLayer data={points} margin={{ top: 10, left: 0, right: 8, bottom: 0 }}>
              <defs>
                <linearGradient id="efferd-planora-growth" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#168451" stopOpacity={0.19} />
                  <stop offset="96%" stopColor="#168451" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5" />
              <XAxis dataKey="label" axisLine={false} tickLine={false} tickMargin={10} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
              <YAxis allowDecimals={false} width={33} axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Area dataKey="total" type="monotone" stroke="#168451" strokeWidth={2.3}
                fill="url(#efferd-planora-growth)" dot={{ r: 2, fill: "#fff", strokeWidth: 1.5 }} activeDot={{ r: 4 }} />
            </AreaChart>
          </ChartContainer>
        ) : (
          <div className="flex h-[268px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border/80 bg-background/35 px-5 text-center text-muted-foreground">
            <img
              src="/illustrations/empty-growth.svg"
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              className="mb-1 h-[126px] w-[112px] object-contain opacity-90 sm:h-[138px] sm:w-[128px]"
            />
            <p className="text-[13px] font-medium text-foreground">Seu crescimento aparecerá aqui</p>
            <p className="max-w-[260px] text-[12px] leading-5">O gráfico será preenchido após o primeiro cadastro.</p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
