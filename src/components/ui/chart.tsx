import * as React from "react"
import { ResponsiveContainer, Tooltip } from "recharts"
import { cn } from "@/lib/utils"

export type ChartConfig = Record<string, { label: string; color: string }>

const ChartContext = React.createContext<ChartConfig>({})

function ChartContainer({
  id, className, config, children, ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  config: ChartConfig
  children: React.ReactElement
}) {
  const fallbackId = React.useId()
  const chartId = id ?? "chart-" + fallbackId.replace(/:/g, "")
  const style = Object.fromEntries(
    Object.entries(config).map(([key, item]) => ["--color-" + key, item.color]),
  ) as React.CSSProperties
  return (
    <ChartContext.Provider value={config}>
      <div
        id={chartId}
        data-slot="chart"
        className={cn("flex aspect-auto h-[285px] w-full justify-center text-xs [&_.recharts-cartesian-axis-tick_text]:fill-muted-foreground [&_.recharts-tooltip-cursor]:fill-muted/40 [&_.recharts-layer]:outline-none", className)}
        style={style}
        {...props}
      >
        <ResponsiveContainer width="100%" height="100%" minHeight={150}>
          {children}
        </ResponsiveContainer>
      </div>
    </ChartContext.Provider>
  )
}

type TooltipEntry = {
  name?: string
  dataKey?: string | number
  value?: string | number
  color?: string
  payload?: { month?: string; newCompanies?: number }
}

function ChartTooltipContent({
  active, payload, label,
}: {
  active?: boolean
  payload?: readonly TooltipEntry[]
  label?: React.ReactNode
}) {
  const config = React.useContext(ChartContext)
  if (!active || !payload?.length) return null

  return (
    <div className="min-w-[150px] rounded-xl border border-border/80 bg-background/95 px-3 py-2.5 text-xs shadow-xl backdrop-blur-sm">
      {label != null && <div className="mb-2 text-[11px] font-medium capitalize text-muted-foreground">{label}</div>}
      {payload.map((entry, index) => (
        <div key={String(entry.dataKey ?? entry.name ?? index)} className="flex items-center justify-between gap-5 py-0.5">
          <span className="flex items-center gap-2 text-muted-foreground">
            <span className="size-2 rounded-full" style={{ backgroundColor: entry.color ?? "var(--color-total)" }} />
            {config[String(entry.dataKey)]?.label ?? entry.name ?? "Empresas"}
          </span>
          <span className="font-semibold tabular-nums text-foreground">{Number(entry.value ?? 0).toLocaleString("pt-BR")}</span>
        </div>
      ))}
    </div>
  )
}

const ChartTooltip = Tooltip
export { ChartContainer, ChartTooltip, ChartTooltipContent }
