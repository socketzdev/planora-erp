import { useMemo, useState, type ComponentType, type ReactNode } from "react"
import {
  ArrowRight, ArrowUpRight, Building2, CheckCircle2, ChevronRight, CirclePlus,
  Layers3, Search, ShieldCheck, Store, TrendingUp,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { AdminOverview, Company } from "@/lib/auth-client"
import { cn } from "@/lib/utils"

type IconType = ComponentType<{ className?: string; strokeWidth?: number }>
const formatNumber = new Intl.NumberFormat("pt-BR")
const formatDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" })

function Heading({ title, subtitle, action }: { title: string; subtitle: string; action?: ReactNode }) {
  return (
    <CardHeader className="flex flex-row items-start justify-between gap-4 px-6 pb-0 pt-6">
      <div className="min-w-0 space-y-1.5">
        <CardTitle className="text-[15px] font-semibold tracking-[-.035em] text-[#202b23]">{title}</CardTitle>
        <CardDescription className="text-xs text-[#9aa69d]">{subtitle}</CardDescription>
      </div>
      {action}
    </CardHeader>
  )
}

function Statistic({
  title, caption, value, icon: Icon, primary = false, onExplore, loading,
}: {
  title: string
  caption: string
  value: number
  icon: IconType
  primary?: boolean
  onExplore: () => void
  loading: boolean
}) {
  return (
    <Card className={cn(
      "group gap-0 overflow-hidden rounded-[19px] border-[#e7ece8] py-0 shadow-[0_3px_16px_rgba(25,55,35,.025)] transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md",
      primary ? "border-[#087d50] bg-[radial-gradient(ellipse_at_90%_10%,rgba(93,216,157,.33),transparent_65%),linear-gradient(125deg,#006c46,#058357)] text-white" : "bg-white",
    )}>
      <CardHeader className="flex flex-row items-start gap-3 px-5 pb-0 pt-5">
        <span className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-[12px] border",
          primary ? "border-white/20 bg-white/95 text-[#0a8153]" : "border-[#e3eee6] bg-[#f2f9f4] text-[#0b8655]",
        )}>
          <Icon className="size-[19px]" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <CardTitle className={cn("text-sm font-semibold tracking-[-.035em]", primary && "text-white")}>{title}</CardTitle>
          <CardDescription className={cn("mt-1 text-[11px]", primary ? "text-white/65" : "text-[#9ba69e]")}>{caption}</CardDescription>
        </div>
        <ArrowUpRight className={cn("size-4 shrink-0", primary ? "text-white/60" : "text-[#a5afa7]")} />
      </CardHeader>
      <CardContent className="flex-1 px-5 pb-5 pt-6">
        {loading ? <Skeleton className={cn("h-10 w-20", primary && "bg-white/20")} /> :
          <p className={cn("text-[35px] font-semibold leading-none tracking-[-.065em] tabular-nums", primary ? "text-white" : "text-[#1c2a21]")}>
            {formatNumber.format(value)}
          </p>}
      </CardContent>
      <CardFooter className={cn(
        "flex min-h-11 items-center justify-between border-t px-5 py-3",
        primary ? "border-emerald-100 bg-[#f7fbf8] text-[#086a46]" : "border-[#eef1ee] text-[#718078]",
      )}>
        <button onClick={onExplore} type="button"
          className="flex w-full items-center justify-between gap-2 text-left text-[11px] font-medium outline-none hover:underline focus-visible:rounded focus-visible:ring-2 focus-visible:ring-emerald-300">
          <span>{primary ? "Explorar empresas" : "Ver detalhes"}</span>
          <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </button>
      </CardFooter>
    </Card>
  )
}

export function OverviewStats({
  data, loading, onCompanies, onChart,
}: {
  data: AdminOverview | null
  loading: boolean
  onCompanies: () => void
  onChart: () => void
}) {
  const kpi = data?.summary
  return (
    <section aria-label="Indicadores da plataforma" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <Statistic title="Empresas cadastradas" caption="Total de negócios na Planora"
        value={kpi?.totalCompanies ?? 0} icon={Building2} primary
        onExplore={onCompanies} loading={loading && !data} />
      <Statistic title="Empresas ativas" caption="Negócios ativos na plataforma"
        value={kpi?.activeCompanies ?? 0} icon={ShieldCheck}
        onExplore={onCompanies} loading={loading && !data} />
      <Statistic title="Novas neste mês" caption="Empresas criadas no período"
        value={kpi?.newThisMonth ?? 0} icon={TrendingUp}
        onExplore={onChart} loading={loading && !data} />
    </section>
  )
}

function ChartBars({ points }: { points: AdminOverview["trend"] }) {
  const max = Math.max(1, ...points.map(point => point.total))
  return (
    <div className="relative h-[220px] w-full pt-4">
      <div className="pointer-events-none absolute inset-x-0 bottom-8 top-4 flex flex-col justify-between" aria-hidden="true">
        {[0, 1, 2, 3].map(line => <div key={line} className="border-t border-dashed border-[#e9eeea]" />)}
      </div>
      <div className="relative flex h-full items-stretch justify-around gap-2 sm:gap-3" role="img"
        aria-label={"Histórico mensal de empresas: " + points.map(point => point.label + " " + point.month.slice(0, 4) + ", " + point.total).join("; ")}>
        {points.map((point, index) => {
          const height = Math.max(3, (point.total / max) * 100)
          const selected = index === points.length - 1
          return (
            <div className="group relative flex min-w-0 flex-1 flex-col items-center justify-end" key={point.month}>
              <div className="relative flex h-full w-full max-w-[74px] items-end">
                <div tabIndex={0}
                  aria-label={point.label + " " + point.month.slice(0, 4) + ": " + point.total + " empresas; " + point.newCompanies + " novas"}
                  className={cn(
                    "relative w-full cursor-default rounded-t-[10px] outline-none transition-[height,background] duration-300 focus-visible:ring-2 focus-visible:ring-[#0a9961]",
                    selected
                      ? "bg-gradient-to-b from-[#078d5b] via-[#77c6a1] to-[#eef9f1]"
                      : "bg-gradient-to-b from-[#c7e3d2] via-[#e2f1e7] to-[#f3faf5] group-hover:from-[#4cad7e] group-hover:via-[#b7deca]",
                  )}
                  style={{ height: height + "%" }}>
                  <div className="pointer-events-none absolute bottom-[calc(100%+12px)] left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-xl bg-[#17241b] px-3 py-2 text-[11px] text-white shadow-xl group-hover:block group-focus-within:block">
                    <div className="text-white/65">{point.label} {point.month.slice(0, 4)}</div>
                    <div className="mt-1 font-semibold">{formatNumber.format(point.total)} empresas</div>
                    <div className="mt-0.5 text-[10px] text-[#a9dfbf]">+{point.newCompanies} neste mês</div>
                  </div>
                </div>
              </div>
              <span className={cn("mt-3 text-[10px] font-medium capitalize", selected ? "text-[#128358]" : "text-[#9aa59d]")}>
                {point.label}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function GrowthChart({ data, loading, onCreate }: {
  data: AdminOverview | null
  loading: boolean
  onCreate: () => void
}) {
  const [range, setRange] = useState("6")
  const points = data?.trend.slice(-Number(range)) ?? []
  const hasCompanies = (data?.summary.totalCompanies ?? 0) > 0
  return (
    <Card id="growth-chart" className="min-w-0 gap-0 rounded-[20px] border-[#e7ece8] bg-white py-0 shadow-none">
      <Heading title="Crescimento da plataforma" subtitle="Evolução de empresas cadastradas"
        action={<Tabs value={range} onValueChange={setRange} aria-label="Período do gráfico">
          <TabsList className="h-8 bg-[#f4f6f4]">
            <TabsTrigger value="6" className="h-6 px-2.5 text-[11px]">6 meses</TabsTrigger>
            <TabsTrigger value="12" className="h-6 px-2.5 text-[11px]">12 meses</TabsTrigger>
          </TabsList>
        </Tabs>} />
      <CardContent className="px-6 pb-6 pt-5">
        {loading && !data ? (
          <div className="space-y-7">
            <Skeleton className="h-10 w-28" />
            <div className="flex h-[220px] items-end gap-4">
              {[42, 58, 76, 55, 80, 68].map((h, i) => <Skeleton key={i} className="flex-1" style={{ height: h + "%" }} />)}
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-end gap-3">
              <p className="text-[33px] font-semibold leading-none tracking-[-.065em] tabular-nums text-[#1b2b20]">
                {formatNumber.format(data?.summary.totalCompanies ?? 0)}
              </p>
              <Badge variant="success" className="mb-0.5 gap-1.5">
                <TrendingUp className="size-3" /> Empresas no total
              </Badge>
            </div>
            {hasCompanies ? <ChartBars points={points} /> : (
              <div className="relative mt-5 flex min-h-[224px] flex-col items-center justify-center overflow-hidden rounded-[16px] border border-dashed border-[#dce9df] bg-[linear-gradient(180deg,#f9fdfa,#fff)] px-4 text-center">
                <div className="mb-3 flex size-11 items-center justify-center rounded-2xl border border-[#dcf0e2] bg-[#ecf8ef] text-[#098253]">
                  <TrendingUp className="size-5" strokeWidth={1.75} />
                </div>
                <p className="text-[13px] font-semibold text-[#26382c]">O crescimento começa aqui</p>
                <p className="mt-1 max-w-[270px] text-[11px] leading-5 text-[#8b9b8f]">
                  Assim que cadastrar uma empresa, o gráfico mostrará os dados reais da plataforma.
                </p>
                <Button variant="outline" size="sm" className="mt-3.5 rounded-lg border-[#d6e7db] text-[11px] text-[#077e50] shadow-none hover:bg-[#ebf7ee]" onClick={onCreate}>
                  <CirclePlus className="size-3.5" /> Criar empresa
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

export function PlatformPanel({ data, loading, onCompanies }: {
  data: AdminOverview | null
  loading: boolean
  onCompanies: () => void
}) {
  const total = data?.summary.totalCompanies ?? 0
  const active = data?.summary.activeCompanies ?? 0
  const inactive = data?.summary.inactiveCompanies ?? 0
  const share = total > 0 ? Math.round((active / total) * 100) : 0

  return (
    <Card className="min-w-0 gap-0 rounded-[20px] border-[#e7ece8] bg-white py-0 shadow-none">
      <Heading title="Sua plataforma" subtitle="Operação e distribuição dos negócios"
        action={<Badge variant="success" className="text-[10px]"><span className="size-1.5 rounded-full bg-[#10aa68]" /> Disponível</Badge>} />
      <CardContent className="flex flex-1 flex-col px-6 pb-6 pt-5">
        <div className="flex items-center gap-3 rounded-2xl border border-[#edf2ee] bg-[#f8faf8] p-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-[14px] bg-[#e2f3e7] text-[#0c8353]">
            <Store className="size-6" strokeWidth={1.6} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold tracking-[-.035em]">Planora Food</p>
            <p className="mt-1 text-[11px] text-[#94a098]">Restaurantes e delivery</p>
          </div>
          <Badge variant="outline" className="border-[#dce8df] bg-white text-[#55725c]">Ativa</Badge>
        </div>
        <div className="mt-6">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-[11px] text-[#92a097]">Empresas na plataforma</p>
              {loading && !data ? <Skeleton className="mt-2 h-9 w-16" /> :
                <p className="mt-1 text-[29px] font-semibold tracking-[-.065em] tabular-nums">{formatNumber.format(total)}</p>}
            </div>
            <Badge variant="muted">Único módulo</Badge>
          </div>
          <Progress value={share} className="mt-4 h-2.5" aria-label={share + "% de empresas ativas"} />
          <p className="mt-2 text-[11px] text-[#9ba69f]">{share}% das empresas cadastradas estão ativas</p>
        </div>
        <Separator className="my-5 bg-[#eef1ee]" />
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-[#eaf0eb] bg-[#f9fbf9] p-3.5">
            <CheckCircle2 className="size-4 text-[#08955e]" />
            <p className="mt-3 text-[23px] font-semibold tracking-[-.05em] tabular-nums">{formatNumber.format(active)}</p>
            <p className="mt-1 text-[11px] text-[#9aa59b]">Empresas ativas</p>
          </div>
          <div className="rounded-xl border border-[#eaf0eb] bg-[#f9fbf9] p-3.5">
            <Layers3 className="size-4 text-[#8e9e92]" />
            <p className="mt-3 text-[23px] font-semibold tracking-[-.05em] tabular-nums">{formatNumber.format(inactive)}</p>
            <p className="mt-1 text-[11px] text-[#9aa59b]">Inativas</p>
          </div>
        </div>
        <Button variant="ghost" onClick={onCompanies}
          className="mt-4 h-9 w-full justify-between rounded-xl px-2 text-xs font-medium text-[#0b7c50] hover:bg-[#f1f8f2] hover:text-[#076541]">
          Ver empresas <ChevronRight className="size-4" />
        </Button>
      </CardContent>
    </Card>
  )
}

export function CompaniesTable({ data, loading, onCreate }: {
  data: AdminOverview | null
  loading: boolean
  onCreate: () => void
}) {
  const [query, setQuery] = useState("")
  const [status, setStatus] = useState("all")
  const [expanded, setExpanded] = useState(false)
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("pt-BR")
    return (data?.companies ?? []).filter(item => {
      return (status === "all" || item.status === status) &&
        (!normalized || item.name.toLocaleLowerCase("pt-BR").includes(normalized) || item.phone.includes(normalized))
    })
  }, [data, query, status])
  const visible = filtered.slice(0, expanded ? 100 : 6)

  return (
    <Card id="companies-table" className="gap-0 rounded-[20px] border-[#e7ece8] bg-white py-0 shadow-none">
      <CardHeader className="flex flex-col gap-4 px-6 pb-5 pt-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <CardTitle className="text-[15px] font-semibold tracking-[-.035em]">Empresas recentes</CardTitle>
          <CardDescription className="mt-1.5 text-xs text-[#9ba59d]">Acompanhe os negócios cadastrados na Planora.</CardDescription>
        </div>
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 sm:w-[220px] lg:w-[255px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#a1ada4]" />
            <Input value={query} onChange={e => { setQuery(e.target.value); setExpanded(false) }}
              placeholder="Buscar empresa..." aria-label="Buscar empresa"
              className="h-9 rounded-lg border-[#e5ebe6] bg-white pl-9 text-xs shadow-none focus-visible:ring-emerald-200/80" />
          </div>
          <Select value={status} onValueChange={value => { setStatus(value); setExpanded(false) }}>
            <SelectTrigger className="w-full sm:w-[118px]" aria-label="Filtrar empresas por status">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas</SelectItem>
              <SelectItem value="active">Ativas</SelectItem>
              <SelectItem value="inactive">Inativas</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <div className="mx-6 mb-6 overflow-hidden rounded-xl border border-[#edf0ed]">
        <Table className="min-w-[660px]">
          <TableHeader className="bg-[#f8faf8]">
            <TableRow className="hover:bg-transparent">
              <TableHead>Empresa</TableHead>
              <TableHead>Plataforma</TableHead>
              <TableHead>Criada em</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Contato</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && !data && Array.from({ length: 3 }).map((_, i) => (
              <TableRow key={i}>
                {Array.from({ length: 5 }).map((_, j) => (
                  <TableCell key={j}><Skeleton className="h-5 w-full max-w-28" /></TableCell>
                ))}
              </TableRow>
            ))}
            {visible.map(company => <CompanyRow key={company.id} company={company} />)}
          </TableBody>
        </Table>
        {!loading && filtered.length === 0 && (
          <div className="flex min-h-[220px] flex-col items-center justify-center px-5 py-8 text-center">
            <span className="flex size-12 items-center justify-center rounded-2xl border border-[#e4f1e8] bg-[#f1faf3] text-[#14865a]">
              {query || status !== "all" ? <Search className="size-[22px]" /> : <Building2 className="size-[22px]" />}
            </span>
            <p className="mt-4 text-[13px] font-semibold text-[#263429]">
              {query || status !== "all" ? "Nenhuma empresa encontrada" : "Tudo pronto para sua primeira empresa"}
            </p>
            <p className="mt-1.5 max-w-[350px] text-xs leading-5 text-[#95a198]">
              {query || status !== "all"
                ? "Tente buscar outro nome ou alterar o filtro."
                : "Quando cadastrar empresas, todas aparecerão aqui com os respectivos status."}
            </p>
            {!(query || status !== "all") &&
              <Button size="sm" variant="outline" onClick={onCreate}
                className="mt-4 rounded-lg border-[#dceade] text-xs text-[#0d8054] shadow-none hover:bg-[#eff9f1]">
                <CirclePlus className="size-3.5" /> Criar primeira empresa
              </Button>}
          </div>
        )}
      </div>
      {filtered.length > 6 && (
        <CardFooter className="flex items-center justify-between border-t border-[#eff1ee] px-6 py-3">
          <p className="text-[11px] text-[#99a79c]">Mostrando {visible.length} de {filtered.length} empresas recentes</p>
          <Button variant="ghost" size="sm" onClick={() => setExpanded(old => !old)}
            className="rounded-lg text-xs text-[#11845b] hover:bg-[#f1f8f2]">
            {expanded ? "Mostrar menos" : "Ver todas"} <ArrowRight className="size-3.5" />
          </Button>
        </CardFooter>
      )}
    </Card>
  )
}

function CompanyRow({ company }: { company: Company }) {
  return (
    <TableRow>
      <TableCell>
        <div className="flex items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[#e2f1e6] bg-[#f2faf4] text-[#0c8756]">
            <Store className="size-4" strokeWidth={1.8} />
          </div>
          <p className="max-w-64 truncate text-xs font-semibold text-[#2c392f]">{company.name}</p>
        </div>
      </TableCell>
      <TableCell className="text-xs text-[#77857a]">Planora Food</TableCell>
      <TableCell className="text-xs text-[#77857a]">{formatDate.format(new Date(company.createdAt))}</TableCell>
      <TableCell>
        <Badge variant={company.status === "active" ? "success" : "muted"}>
          <span className={cn("size-1.5 rounded-full", company.status === "active" ? "bg-[#13a66c]" : "bg-[#a3aea4]")} />
          {company.status === "active" ? "Ativa" : "Inativa"}
        </Badge>
      </TableCell>
      <TableCell className="text-xs text-[#77857a]">{company.phone || <span className="text-[#b0b9b1]">Não informado</span>}</TableCell>
    </TableRow>
  )
}
