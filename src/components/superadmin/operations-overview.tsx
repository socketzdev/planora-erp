import { useState } from "react"
import {
  ArrowRight, ArrowUpRight, Building2, CheckCircle2, CirclePlus,
  Plus, Store, TrendingUp,
} from "lucide-react"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle,
} from "@/components/ui/card"
import {
  ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig,
} from "@/components/ui/chart"
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { RecentCompanies } from "./recent-companies"
import type { AdminOverview } from "@/lib/auth-client"

const format = new Intl.NumberFormat("pt-BR")
const chartConfig = {
  total: { label: "Empresas", color: "#168451" },
} satisfies ChartConfig

type Props = {
  data: AdminOverview
  onCreate: () => void
  onCompanies: () => void
}

function Metric({ icon: Icon, label, value, hint }: {
  icon: typeof Building2
  label: string
  value: number
  hint: string
}) {
  return (
    <div className="flex min-w-0 flex-1 items-start justify-between gap-3 px-5 py-5 sm:px-6">
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
        <p className="mt-4 text-[33px] leading-none font-semibold tracking-[-.065em] tabular-nums text-foreground">{format.format(value)}</p>
        <p className="mt-3 text-[12px] text-muted-foreground">{hint}</p>
      </div>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] border border-border bg-background text-[#21784D]">
        <Icon className="size-[18px]" strokeWidth={1.8} />
      </span>
    </div>
  )
}

function Summary({ data, onCompanies, onCreate }: Props) {
  const total = data.summary.totalCompanies
  return (
    <section aria-label="Indicadores da plataforma" className="grid gap-3 lg:grid-cols-[1.03fr_1fr]">
      <Card className="relative isolate min-h-[180px] overflow-hidden rounded-2xl border-[#D7E8DC] bg-[linear-gradient(118deg,#F0FAF3_0%,#FBFDFC_56%,#FFFFFF_100%)] py-0 shadow-none">
        <div className="pointer-events-none absolute -right-6 -top-14 -z-10 size-48 rounded-full border border-[#DCEFE2]" aria-hidden="true" />
        <div className="pointer-events-none absolute right-9 -top-7 -z-10 size-36 rounded-full border border-[#E3F1E7]" aria-hidden="true" />
        <CardContent className="flex h-full min-h-[180px] flex-col justify-between p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-[13px] font-semibold text-[#315542]">
              <Building2 className="size-[17px]" strokeWidth={1.8} /> Empresas cadastradas
            </div>
            <Badge variant="outline" className="border-[#CEE5D5] bg-white/85 text-[#386C4B]">Planora Food</Badge>
          </div>
          <div className="mt-4 flex items-end justify-between gap-3">
            <div>
              <p className="text-[49px] leading-none font-semibold tracking-[-.09em] tabular-nums text-[#123C27]">{format.format(total)}</p>
              <p className="mt-2 text-[12px] text-[#577666]">Total na plataforma</p>
            </div>
            <Button size="sm" variant={total ? "outline" : "default"} onClick={total ? onCompanies : onCreate}
              className="h-9 rounded-lg px-3 text-[12px] shadow-none">
              {total ? "Ver empresas" : "Criar empresa"}
              {total ? <ArrowUpRight className="size-4" /> : <Plus className="size-4" />}
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card className="min-h-[180px] rounded-2xl border-border bg-card py-0 shadow-none">
        <CardContent className="flex h-full flex-col justify-center p-0 sm:flex-row sm:items-center">
          <Metric icon={CheckCircle2} label="Em operação" value={data.summary.activeCompanies} hint="Empresas ativas" />
          <Separator className="hidden h-24 sm:block" orientation="vertical" />
          <Separator className="sm:hidden" orientation="horizontal" />
          <Metric icon={TrendingUp} label="Novas neste mês" value={data.summary.newThisMonth} hint="Cadastros recentes" />
        </CardContent>
      </Card>
    </section>
  )
}

function GrowthChart({ data, onCreate }: Pick<Props, "data" | "onCreate">) {
  const [range, setRange] = useState("6")
  const series = data.trend.slice(-Number(range))
  const hasCompanies = data.summary.totalCompanies > 0

  return (
    <Card className="min-w-0 gap-0 overflow-hidden rounded-2xl border-border bg-card py-0 shadow-none">
      <CardHeader className="flex flex-row items-center justify-between gap-3 px-5 pb-0 pt-5 sm:px-6">
        <div>
          <CardTitle className="text-[15px] tracking-[-.025em]">Crescimento de empresas</CardTitle>
          <CardDescription className="mt-1.5 text-[12px]">Evolução dos cadastros na Planora</CardDescription>
        </div>
        <CardAction>
          <Tabs value={range} onValueChange={setRange}>
            <TabsList aria-label="Período do gráfico" className="h-8">
              <TabsTrigger value="6" className="h-6 px-3">6 meses</TabsTrigger>
              <TabsTrigger value="12" className="h-6 px-3">12 meses</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardAction>
      </CardHeader>
      <CardContent className="px-5 pb-5 pt-5 sm:px-6">
        {hasCompanies ? (
          <ChartContainer config={chartConfig} className="h-[220px] w-full">
            <AreaChart data={series} accessibilityLayer margin={{ left: -10, right: 8, top: 9, bottom: 0 }}>
              <defs>
                <linearGradient id="planora-growth-v4" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#5EBB82" stopOpacity={0.27} />
                  <stop offset="100%" stopColor="#5EBB82" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#E8EDE9" strokeDasharray="3 5" vertical={false} />
              <XAxis dataKey="label" axisLine={false} tickLine={false} tickMargin={12} tick={{ fill: "#60736A", fontSize: 11 }} />
              <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={30} tick={{ fill: "#60736A", fontSize: 11 }} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Area dataKey="total" type="monotone" stroke="#168451" strokeWidth={2.5}
                fill="url(#planora-growth-v4)" dot={{ r: 2.5, strokeWidth: 2, fill: "#fff" }} activeDot={{ r: 5 }} />
            </AreaChart>
          </ChartContainer>
        ) : (
          <div className="relative flex h-[220px] flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-border bg-[#FCFDFC] px-5 text-center">
            <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-60" preserveAspectRatio="none" viewBox="0 0 500 220" aria-hidden="true">
              <path d="M0 49H500M0 104H500M0 159H500" stroke="#E6EDE8" strokeDasharray="4 6" />
            </svg>
            <div className="relative flex size-10 items-center justify-center rounded-xl border border-[#DDECE2] bg-white text-[#227A50] shadow-sm">
              <TrendingUp className="size-[19px]" strokeWidth={1.8} />
            </div>
            <p className="relative mt-3 text-[13px] font-semibold text-foreground">Seu crescimento aparecerá aqui</p>
            <p className="relative mt-1.5 text-[12px] text-muted-foreground">Cadastre uma empresa para começar o histórico.</p>
            <Button className="relative mt-3 h-8" size="sm" variant="outline" onClick={onCreate}>
              <Plus className="size-3.5" /> Criar primeira empresa
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function PlatformCard({ data, onCompanies, onCreate }: Props) {
  const total = data.summary.totalCompanies
  const active = data.summary.activeCompanies
  const percent = total ? Math.round(active * 100 / total) : 0
  return (
    <Card className="gap-0 rounded-2xl border-border bg-card py-0 shadow-none">
      <CardHeader className="flex flex-row items-start justify-between gap-3 px-5 pb-0 pt-5 sm:px-6">
        <div>
          <CardTitle className="text-[15px] tracking-[-.025em]">Plataforma</CardTitle>
          <CardDescription className="mt-1.5 text-[12px]">Produtos do ecossistema</CardDescription>
        </div>
        <Badge variant="secondary" className="text-[11px]">1 produto</Badge>
      </CardHeader>
      <CardContent className="px-5 pb-5 pt-5 sm:px-6">
        <div className="flex items-center gap-3 rounded-xl border border-border bg-[#F9FBFA] p-3.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-[11px] bg-[#E4F3E9] text-[#14784C]">
            <Store className="size-5" strokeWidth={1.75} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-foreground">Planora Food</p>
            <p className="mt-1 text-[12px] text-muted-foreground">Restaurantes e delivery</p>
          </div>
          <Badge variant="success">Disponível</Badge>
        </div>
        <div className="mt-5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-muted-foreground">Empresas ativas</span>
            <span className="text-[13px] font-semibold tabular-nums">{active} de {total}</span>
          </div>
          <Progress value={percent} className="mt-3 h-2" aria-label={percent + "% de empresas ativas"} />
          <p className="mt-2.5 text-[12px] text-muted-foreground">
            {total ? percent + "% das empresas estão em operação." : "Aguardando o primeiro cadastro."}
          </p>
        </div>
        <Separator className="my-5" />
        <Button onClick={total ? onCompanies : onCreate} variant="ghost"
          className="h-8 w-full justify-between rounded-lg px-2 text-[12px] font-medium text-[#187A4D] hover:bg-[#EDF7F0] hover:text-[#187A4D]">
          {total ? "Gerenciar empresas" : "Adicionar empresa"} <ArrowRight className="size-4" />
        </Button>
      </CardContent>
    </Card>
  )
}

function CompaniesEmpty({ onCreate }: { onCreate: () => void }) {
  return (
    <Card className="gap-0 rounded-2xl border-border bg-card py-0 shadow-none">
      <CardHeader className="px-5 pb-0 pt-5 sm:px-6">
        <CardTitle className="text-[15px] tracking-[-.025em]">Empresas</CardTitle>
        <CardDescription className="mt-1.5 text-[12px]">Gerencie os negócios cadastrados</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col justify-between gap-4 px-5 pb-5 pt-4 sm:flex-row sm:items-center sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-[#FAFCFA] text-[#42715A]">
            <Building2 className="size-5" strokeWidth={1.75} />
          </div>
          <div>
            <p className="text-[13px] font-medium text-foreground">Nenhuma empresa cadastrada</p>
            <p className="mt-1 text-[12px] text-muted-foreground">Comece pelo primeiro cadastro.</p>
          </div>
        </div>
        <Button onClick={onCreate} variant="outline" size="sm"><CirclePlus className="size-4" /> Nova empresa</Button>
      </CardContent>
    </Card>
  )
}

export function OperationsOverview({ data, onCreate, onCompanies }: Props) {
  return (
    <div data-planora-design="studio-console-shadcn-v4" className="space-y-4">
      <Summary data={data} onCreate={onCreate} onCompanies={onCompanies} />
      <section aria-label="Análises e plataforma" className="grid min-w-0 grid-cols-1 items-stretch gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(315px,.85fr)]">
        <GrowthChart data={data} onCreate={onCreate} />
        <PlatformCard data={data} onCreate={onCreate} onCompanies={onCompanies} />
      </section>
      {data.summary.totalCompanies > 0 ?
        <RecentCompanies data={data} /> :
        <CompaniesEmpty onCreate={onCreate} />}
    </div>
  )
}
