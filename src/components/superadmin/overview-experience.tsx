import { useState } from "react"
import {
  ArrowRight, ArrowUpRight, Building2, CheckCircle2,
  Layers3, Plus, Store, TrendingUp, UsersRound,
} from "lucide-react"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { AdminOverview } from "@/lib/auth-client"
import { RecentCompanies } from "./recent-companies"

const numberFormat = new Intl.NumberFormat("pt-BR")
const config = { total: { label: "Empresas", color: "#19865B" } } satisfies ChartConfig

type Callbacks = {
  onCreate: () => void
  onCompanies: () => void
}

export function FirstRunOverview({ onCreate }: Pick<Callbacks, "onCreate">) {
  return (
    <div className="grid items-stretch gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,.85fr)]">
      <Card className="relative isolate min-h-[415px] overflow-hidden rounded-[20px] border-[#E6EBE7] bg-white py-0 shadow-[0_10px_42px_-36px_rgba(11,38,24,.22)]">
        <div className="relative flex flex-1 flex-col justify-between px-6 pb-0 pt-8 sm:px-9 sm:pt-10">
          <div className="relative z-10 max-w-[490px]">
            <Badge variant="outline" className="gap-1.5 rounded-full border-[#DDE8E0] bg-[#F8FBF9] px-3 py-1.5 text-[10px] font-semibold tracking-[.05em] text-[#4E765B]">
              <span className="size-1.5 rounded-full bg-[#18A567]" /> PRIMEIRO ACESSO
            </Badge>

            <h2 className="mt-6 max-w-[470px] text-[30px] font-semibold leading-[1.15] tracking-[-.06em] text-[#15251B] sm:text-[35px]">
              Comece pela sua
              <span className="block text-[#218457]">primeira empresa.</span>
            </h2>
            <p className="mt-4 max-w-[375px] text-[13px] leading-[1.8] text-[#7E8E82]">
              Cadastre o primeiro negócio da Planora Food. Assim que ele existir,
              este espaço passa a mostrar os dados reais da sua plataforma.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Button
                onClick={onCreate}
                className="h-10 rounded-[10px] bg-[#147A50] px-5 text-[12px] font-semibold text-white shadow-[0_5px_14px_-9px_rgba(10,92,54,.7)] hover:bg-[#0E6642]"
              >
                <Plus className="size-4" /> Criar primeira empresa <ArrowUpRight className="ml-1 size-3.5" />
              </Button>
              <span className="text-[11px] text-[#9AA69D]">Apenas nome e telefone opcional</span>
            </div>
          </div>

          <div className="pointer-events-none absolute -right-10 top-9 hidden w-[228px] rotate-[6deg] rounded-[18px] border border-[#E3E9E4] bg-white/85 p-4 shadow-[0_22px_50px_-34px_rgba(17,63,38,.3)] backdrop-blur-sm xl:block" aria-hidden="true">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 items-center justify-center rounded-xl bg-[#E9F6EC] text-[#147B4F]">
                <Store className="size-4" />
              </span>
              <div className="min-w-0">
                <span className="block text-[11px] font-semibold text-[#2A3E30]">Planora Food</span>
                <span className="block text-[9px] text-[#9AAC9D]">Novo cadastro</span>
              </div>
            </div>
            <div className="mt-5 space-y-2.5">
              <span className="block h-2.5 w-[70%] rounded-full bg-[#E8ECE9]" />
              <span className="block h-2.5 w-[95%] rounded-full bg-[#F0F3F0]" />
              <span className="block h-2.5 w-[53%] rounded-full bg-[#EFF2EF]" />
            </div>
            <div className="mt-5 flex h-9 items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#C5DEC9] bg-[#F5FBF6] text-[10px] text-[#278154]">
              <Plus className="size-3" /> Sua empresa aqui
            </div>
          </div>

          <div className="relative z-10 mt-12 grid gap-3 border-t border-[#EDF1ED] py-5 sm:grid-cols-3 sm:gap-0">
            {[
              { n: "01", label: "Criar empresa", sub: "Disponível", active: true },
              { n: "02", label: "Configurar o Food", sub: "Em desenvolvimento", active: false },
              { n: "03", label: "Iniciar operação", sub: "Em desenvolvimento", active: false },
            ].map((step, index) => (
              <div key={step.n} className={"flex items-center gap-2.5 " + (index ? "sm:border-l sm:border-[#ECF0EC] sm:pl-4" : "")}>
                <div className={"flex size-8 shrink-0 items-center justify-center rounded-[10px] text-[10px] font-bold " +
                  (step.active ? "bg-[#E7F5EA] text-[#157D4F]" : "bg-[#F4F6F4] text-[#9BA99E]")}>
                  {step.n}
                </div>
                <div className="min-w-0">
                  <span className={"block truncate text-[11px] font-semibold " + (step.active ? "text-[#243D2C]" : "text-[#849188]")}>{step.label}</span>
                  <span className="mt-0.5 block text-[10px] text-[#A4AEA5]">{step.sub}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <Card className="gap-0 rounded-[20px] border-[#E6EBE7] bg-[#FDFEFD] py-0 shadow-none">
        <CardHeader className="px-6 pb-0 pt-7">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#97A79A]">PLATAFORMA</p>
            <Badge variant="outline" className="border-[#DFEEE3] bg-[#F4FAF5] text-[10px] text-[#397C54]">
              Cadastro disponível
            </Badge>
          </div>
          <CardTitle className="mt-5 text-[17px] font-semibold tracking-[-.045em] text-[#1A2E20]">Seu ambiente</CardTitle>
          <CardDescription className="mt-1 text-[12px] text-[#94A397]">Uma plataforma para começar.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-1 flex-col px-6 pb-6 pt-7">
          <div className="flex items-center gap-3 rounded-xl border border-[#E6EEE8] bg-white p-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-[11px] bg-[#E7F5EB] text-[#188357]">
              <Store className="size-[20px]" strokeWidth={1.7} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-[#293B2E]">Planora Food</p>
              <p className="mt-1 text-[11px] text-[#9CAB9E]">Restaurantes e delivery</p>
            </div>
            <CheckCircle2 className="size-4 text-[#2F9765]" />
          </div>
          <Separator className="my-6 bg-[#EEF1EE]" />
          <div className="flex items-baseline justify-between">
            <span className="text-[12px] text-[#7E9082]">Empresas cadastradas</span>
            <span className="text-[23px] font-semibold tabular-nums tracking-[-.06em] text-[#293B2D]">0</span>
          </div>
          <div className="mt-5 space-y-4">
            <p className="text-[10px] font-semibold uppercase tracking-[.1em] text-[#A0ADA3]">O QUE ACONTECE DEPOIS</p>
            <div className="flex items-center gap-2.5 text-[12px] text-[#627465]"><Building2 className="size-[16px] text-[#7DA68B]" /><span>Organize seus cadastros</span></div>
            <div className="flex items-center gap-2.5 text-[12px] text-[#627465]"><TrendingUp className="size-[16px] text-[#7DA68B]" /><span>Acompanhe o crescimento</span></div>
            <div className="flex items-center gap-2.5 text-[12px] text-[#627465]"><UsersRound className="size-[16px] text-[#7DA68B]" /><span>Consulte empresas ativas</span></div>
          </div>
          <div className="mt-auto pt-7">
            <div className="rounded-[10px] border border-[#E7ECE8] bg-[#F8FAF8] p-3 text-[11px] leading-[1.6] text-[#8A988D]">
              Os indicadores são preenchidos com dados do banco, sem empresas ou receitas fictícias.
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function MetricCell({ label, value, icon: Icon, className = "" }: {
  label: string; value: number; icon: typeof Building2; className?: string
}) {
  return (
    <div className={"flex min-w-0 items-center gap-3 px-5 py-4 " + className}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#F0F6F1] text-[#24865A]">
        <Icon className="size-4" strokeWidth={1.7} />
      </span>
      <div className="min-w-0">
        <p className="truncate text-[11px] text-[#8B9A8E]">{label}</p>
        <p className="mt-1 text-[25px] font-semibold leading-none tabular-nums tracking-[-.065em] text-[#1B2E20]">{numberFormat.format(value)}</p>
      </div>
    </div>
  )
}

export function PopulatedOverview({ data, onCompanies }: {
  data: AdminOverview
  onCompanies: () => void
}) {
  const [period, setPeriod] = useState("6")
  const stats = data.summary
  const trend = data.trend.slice(-Number(period))
  const ratio = stats.totalCompanies ? Math.round(stats.activeCompanies / stats.totalCompanies * 100) : 0

  return (
    <div className="space-y-5">
      <Card className="gap-0 overflow-hidden rounded-[16px] border-[#E7ECE8] bg-white py-0 shadow-none">
        <div className="grid grid-cols-2 divide-[#EAF0EB] max-sm:divide-y lg:grid-cols-4 lg:divide-x">
          <MetricCell label="Empresas cadastradas" value={stats.totalCompanies} icon={Building2} />
          <MetricCell label="Empresas ativas" value={stats.activeCompanies} icon={CheckCircle2} className="border-l border-[#EAF0EB] lg:border-l-0" />
          <MetricCell label="Empresas inativas" value={stats.inactiveCompanies} icon={Layers3} />
          <MetricCell label="Novas neste mês" value={stats.newThisMonth} icon={TrendingUp} className="border-l border-[#EAF0EB] lg:border-l-0" />
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(270px,.85fr)]">
        <Card id="growth-chart" className="min-w-0 gap-0 scroll-mt-5 rounded-[16px] border-[#E7ECE8] bg-white py-0 shadow-none">
          <CardHeader className="flex flex-row items-center justify-between gap-4 px-6 pb-0 pt-5">
            <div>
              <CardTitle className="text-[14px] font-semibold tracking-[-.03em] text-[#1F3325]">Crescimento de empresas</CardTitle>
              <CardDescription className="mt-1 text-[11px] text-[#9CA99E]">Evolução acumulada dos cadastros</CardDescription>
            </div>
            <Tabs value={period} onValueChange={setPeriod}>
              <TabsList className="h-8 bg-[#F2F5F2]">
                <TabsTrigger className="h-6 px-3 text-[11px]" value="6">6 meses</TabsTrigger>
                <TabsTrigger className="h-6 px-3 text-[11px]" value="12">12 meses</TabsTrigger>
              </TabsList>
            </Tabs>
          </CardHeader>
          <CardContent className="px-5 pb-5 pt-4">
            <ChartContainer config={config} className="h-[230px] w-full">
              <AreaChart data={trend} accessibilityLayer margin={{ top: 7, left: -12, right: 10, bottom: 0 }}>
                <defs>
                  <linearGradient id="planoraGrowthFilled" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#64BF8A" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="#64BF8A" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#EBF0EC" strokeDasharray="3 5" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tickMargin={10} tick={{ fill: "#98A79C", fontSize: 11 }} />
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={29} tick={{ fill: "#A5AFA7", fontSize: 10 }} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Area type="monotone" dataKey="total" stroke="#21885A" strokeWidth={2.4} fill="url(#planoraGrowthFilled)" dot={{ r: 3, fill: "#fff", strokeWidth: 1.6 }} activeDot={{ r: 4 }} />
              </AreaChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card className="gap-0 rounded-[16px] border-[#E7ECE8] bg-white py-0 shadow-none">
          <CardHeader className="px-6 pb-0 pt-5">
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-semibold tracking-[.1em] text-[#9CAB9E]">PLATAFORMA</p>
              <Badge variant="success">Planora Food</Badge>
            </div>
            <CardTitle className="mt-4 text-[15px] font-semibold tracking-[-.04em]">Distribuição de empresas</CardTitle>
            <CardDescription className="mt-1 text-[11px]">Situação dos cadastros</CardDescription>
          </CardHeader>
          <CardContent className="px-6 pb-5 pt-5">
            <div className="flex items-end justify-between">
              <span className="text-[37px] font-semibold leading-none tracking-[-.065em] text-[#193723]">{ratio}%</span>
              <Badge variant="outline" className="text-[10px]">Ativas</Badge>
            </div>
            <Progress value={ratio} className="mt-4 h-2" aria-label={ratio + "% das empresas ativas"} />
            <Separator className="my-6 bg-[#EEF2EF]" />
            <div className="space-y-4">
              <div className="flex items-center justify-between text-[12px]">
                <span className="inline-flex items-center gap-2 text-[#6D7D70]"><span className="size-2 rounded-full bg-[#249566]" />Ativas</span>
                <span className="font-semibold tabular-nums">{numberFormat.format(stats.activeCompanies)}</span>
              </div>
              <div className="flex items-center justify-between text-[12px]">
                <span className="inline-flex items-center gap-2 text-[#6D7D70]"><span className="size-2 rounded-full bg-[#CDD6CF]" />Inativas</span>
                <span className="font-semibold tabular-nums">{numberFormat.format(stats.inactiveCompanies)}</span>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={onCompanies} className="mt-5 w-full rounded-lg text-[11px] shadow-none">
              Ver empresas <ArrowRight className="size-3.5" />
            </Button>
          </CardContent>
        </Card>
      </div>

      <RecentCompanies data={data} />
    </div>
  )
}
