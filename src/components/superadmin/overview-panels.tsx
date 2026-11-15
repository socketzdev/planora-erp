import { useMemo, useState, type ReactNode } from "react"
import {
  ArrowRight, ArrowUpRight, Building2, CheckCircle2, CirclePlus,
  Search, Store, TrendingUp, UsersRound,
} from "lucide-react"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { AdminOverview, Company } from "@/lib/auth-client"

const fmt = new Intl.NumberFormat("pt-BR")
const dateFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" })
const chartConfig = { total: { label: "Empresas", color: "#15935e" } } satisfies ChartConfig
type MetricProps = {
  label: string
  value: number
  caption: string
  icon: typeof Building2
  loading: boolean
  tint?: boolean
  action: () => void
}

function Metric({ label, value, caption, icon: Icon, loading, tint, action }: MetricProps) {
  return (
    <Card className={"group gap-0 rounded-[14px] border-[#E7ECE8] py-0 shadow-none transition-colors hover:border-[#BEDCC7] " + (tint ? "bg-[#F6FBF7]" : "bg-white")}>
      <CardContent className="p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-[11px] font-medium text-[#758479]">{label}</p>
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#EDF6EF] text-[#178252]">
            <Icon className="size-[15px]" strokeWidth={1.8} />
          </span>
        </div>
        <div className="mt-1 flex items-end justify-between gap-2">
          {loading
            ? <Skeleton className="h-9 w-14" />
            : <span className="text-[29px] font-semibold leading-none tracking-[-.065em] tabular-nums text-[#1B2C20]">{fmt.format(value)}</span>}
          <button type="button" onClick={action} className="rounded-md p-1 text-[#A1AFA3] outline-none transition-colors hover:bg-[#E4F4E9] hover:text-[#0C7B4A] focus-visible:ring-2 focus-visible:ring-emerald-300"
            aria-label={"Ver detalhes de " + label}>
            <ArrowUpRight className="size-[15px]" />
          </button>
        </div>
        <p className="mt-2 truncate text-[10px] text-[#A0ADA3]">{caption}</p>
      </CardContent>
    </Card>
  )
}

export function OverviewMetrics({
  data, loading, onCompanies, onGrowth,
}: {
  data: AdminOverview | null
  loading: boolean
  onCompanies: () => void
  onGrowth: () => void
}) {
  const summary = data?.summary
  const waiting = loading && !data
  return (
    <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Indicadores gerais">
      <Metric tint label="Total de empresas" value={summary?.totalCompanies ?? 0} caption="Cadastradas na plataforma" icon={Building2} loading={waiting} action={onCompanies} />
      <Metric label="Empresas ativas" value={summary?.activeCompanies ?? 0} caption="Negócios ativos" icon={CheckCircle2} loading={waiting} action={onCompanies} />
      <Metric label="Empresas inativas" value={summary?.inactiveCompanies ?? 0} caption="Atualmente inativas" icon={UsersRound} loading={waiting} action={onCompanies} />
      <Metric label="Novas no mês" value={summary?.newThisMonth ?? 0} caption="Cadastros neste mês" icon={TrendingUp} loading={waiting} action={onGrowth} />
    </section>
  )
}

function PanelTitle({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
  return (
    <CardHeader className="flex flex-row items-center justify-between gap-3 px-4 pb-0 pt-4 sm:px-5 sm:pt-5">
      <div className="min-w-0">
        <CardTitle className="text-[13px] font-semibold tracking-[-.025em] text-[#213128]">{title}</CardTitle>
        <CardDescription className="mt-1 text-[10px] text-[#9AA69D]">{detail}</CardDescription>
      </div>
      {action}
    </CardHeader>
  )
}

export function CompanyGrowth({ data, loading, onCreate }: {
  data: AdminOverview | null
  loading: boolean
  onCreate: () => void
}) {
  const [range, setRange] = useState("6")
  const series = (data?.trend ?? []).slice(-Number(range))
  const nonempty = Boolean(data?.summary.totalCompanies)
  const isLoading = loading && !data

  return (
    <Card id="growth-chart" className="min-w-0 gap-0 scroll-mt-4 rounded-[15px] border-[#E7ECE8] bg-white py-0 shadow-none">
      <PanelTitle title="Crescimento" detail="Empresas cadastradas ao longo do tempo"
        action={<Tabs value={range} onValueChange={setRange}>
          <TabsList className="h-[29px] rounded-lg bg-[#F3F6F3]">
            <TabsTrigger value="6" className="h-[23px] px-2.5 text-[10px]">6 meses</TabsTrigger>
            <TabsTrigger value="12" className="h-[23px] px-2.5 text-[10px]">12 meses</TabsTrigger>
          </TabsList>
        </Tabs>} />
      <CardContent className="px-4 pb-4 pt-3 sm:px-5">
        {isLoading ? <Skeleton className="h-[178px] w-full rounded-lg" /> : nonempty ? (
          <ChartContainer config={chartConfig} className="h-[178px] w-full">
            <AreaChart data={series} accessibilityLayer margin={{ left: -8, right: 8, top: 10, bottom: -2 }}>
              <defs>
                <linearGradient id="planoraCompactArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#4FB981" stopOpacity={0.25} />
                  <stop offset="100%" stopColor="#4FB981" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#EDF1ED" strokeDasharray="3 5" />
              <XAxis dataKey="label" axisLine={false} tickLine={false} tickMargin={8} tick={{ fill: "#9AA69D", fontSize: 10 }} />
              <YAxis width={29} allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "#A9B3AA", fontSize: 10 }} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Area dataKey="total" type="monotone" stroke="#128853" strokeWidth={2.2}
                fill="url(#planoraCompactArea)" dot={{ r: 2.5, fill: "#fff", strokeWidth: 1.6 }} activeDot={{ r: 4 }} />
            </AreaChart>
          </ChartContainer>
        ) : (
          <div className="flex h-[178px] flex-col items-center justify-center rounded-xl border border-dashed border-[#E5EDE6] bg-[#FBFDFB] text-center">
            <span className="flex size-8 items-center justify-center rounded-lg bg-[#EBF6ED] text-[#168651]"><TrendingUp className="size-[16px]" /></span>
            <p className="mt-2 text-[11px] font-semibold text-[#36523D]">Sem dados para o gráfico</p>
            <p className="mt-1 text-[10px] text-[#92A195]">O histórico aparece após o primeiro cadastro.</p>
            <Button variant="ghost" size="sm" onClick={onCreate} className="mt-1.5 h-7 text-[10px] text-[#08794A] hover:bg-[#EDF7EF]">
              <CirclePlus className="size-3" /> Criar empresa
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function PlatformOverview({ data, loading, onCompanies }: {
  data: AdminOverview | null
  loading: boolean
  onCompanies: () => void
}) {
  const stats = data?.summary
  const total = stats?.totalCompanies ?? 0
  const active = stats?.activeCompanies ?? 0
  const percent = total ? Math.round(active / total * 100) : 0
  return (
    <Card className="min-w-0 gap-0 rounded-[15px] border-[#E7ECE8] bg-white py-0 shadow-none">
      <PanelTitle title="Planora Food" detail="Plataforma disponível" action={<Badge variant="success" className="gap-1.5 px-2 py-1 text-[10px]"><span className="size-1.5 rounded-full bg-[#16A66A]" /> Ativa</Badge>} />
      <CardContent className="px-4 pb-4 pt-4 sm:px-5">
        <div className="flex items-center gap-2.5 rounded-xl border border-[#ECF0EC] bg-[#FAFCFA] p-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#E6F4EA] text-[#137D4D]"><Store className="size-[18px]" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold text-[#24372A]">Gestão de restaurantes</p>
            <p className="mt-0.5 text-[10px] text-[#9EACA1]">Food · Operações</p>
          </div>
          <Badge variant="outline" className="text-[10px] text-[#77887A]">Única</Badge>
        </div>
        <div className="mt-4 flex items-end justify-between">
          <div>
            <p className="text-[10px] text-[#91A095]">Empresas</p>
            {loading && !data ? <Skeleton className="mt-1 h-7 w-10" /> : <p className="mt-1 text-[24px] font-semibold leading-none tracking-[-.055em] tabular-nums">{fmt.format(total)}</p>}
          </div>
          <p className="text-[10px] text-[#819A88]">{percent}% ativas</p>
        </div>
        <Progress value={percent} className="mt-3 h-[6px]" aria-label={percent + "% de empresas ativas"} />
        <div className="mt-3 flex items-center justify-between">
          <span className="text-[10px] text-[#98A79C]">{fmt.format(active)} ativas · {fmt.format(stats?.inactiveCompanies ?? 0)} inativas</span>
          <Button variant="ghost" size="sm" onClick={onCompanies} className="h-7 rounded-md px-1.5 text-[10px] text-[#0F7D4C] hover:bg-[#EDF7EF]">
            Ver empresas <ArrowRight className="size-3" />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function CompanyRow({ company }: { company: Company }) {
  return (
    <TableRow className="h-[43px]">
      <TableCell className="py-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#EAF6EE] text-[#157C4F]"><Building2 className="size-3.5" /></span>
          <span className="max-w-64 truncate text-[11px] font-semibold text-[#29382D]">{company.name}</span>
        </div>
      </TableCell>
      <TableCell className="py-2 text-[11px] text-[#748276]">Food</TableCell>
      <TableCell className="py-2 text-[11px] text-[#748276]">{dateFmt.format(company.createdAt)}</TableCell>
      <TableCell className="py-2">
        <Badge variant={company.status === "active" ? "success" : "muted"} className="gap-1 text-[10px]">
          <span className={"size-1.5 rounded-full " + (company.status === "active" ? "bg-emerald-500" : "bg-gray-400")} />
          {company.status === "active" ? "Ativa" : "Inativa"}
        </Badge>
      </TableCell>
      <TableCell className="py-2 text-[11px] text-[#748276]">{company.phone || "Não informado"}</TableCell>
    </TableRow>
  )
}

export function RecentCompanies({ data, loading, onCreate }: {
  data: AdminOverview | null
  loading: boolean
  onCreate: () => void
}) {
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState("all")
  const [showAll, setShowAll] = useState(false)
  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("pt-BR")
    return (data?.companies ?? []).filter(company =>
      (filter === "all" || company.status === filter) &&
      (!q || company.name.toLocaleLowerCase("pt-BR").includes(q) || company.phone.includes(q))
    )
  }, [data, query, filter])
  const rows = filtered.slice(0, showAll ? 100 : 5)
  const isLoading = loading && !data

  return (
    <Card id="companies-table" className="gap-0 scroll-mt-4 rounded-[15px] border-[#E7ECE8] bg-white py-0 shadow-none">
      <CardHeader className="flex flex-col justify-between gap-3 px-4 pb-3 pt-4 sm:flex-row sm:items-center sm:px-5">
        <div>
          <CardTitle className="text-[13px] font-semibold tracking-[-.02em]">Empresas recentes</CardTitle>
          <CardDescription className="mt-1 text-[10px] text-[#9DA99F]">Últimas empresas cadastradas</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:w-[194px] sm:flex-none">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#9DAAA0]" />
            <Input placeholder="Buscar empresa" aria-label="Buscar empresa" value={query} onChange={event => { setQuery(event.target.value); setShowAll(false) }}
              className="h-8 w-full rounded-lg border-[#E5EBE6] pl-8 text-[11px] shadow-none" />
          </div>
          <Select value={filter} onValueChange={value => { setFilter(value); setShowAll(false) }}>
            <SelectTrigger aria-label="Filtrar status" className="h-8 w-[98px] rounded-lg text-[11px]">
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
      <div className="mx-4 overflow-hidden rounded-lg border border-[#EDF0ED] sm:mx-5">
        <Table className="min-w-[650px]">
          <TableHeader className="bg-[#FAFCFA]">
            <TableRow className="hover:bg-transparent">
              <TableHead className="h-8 text-[10px]">Empresa</TableHead>
              <TableHead className="h-8 text-[10px]">Plataforma</TableHead>
              <TableHead className="h-8 text-[10px]">Criada em</TableHead>
              <TableHead className="h-8 text-[10px]">Status</TableHead>
              <TableHead className="h-8 text-[10px]">Contato</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && Array.from({ length: 2 }, (_, index) => <TableRow key={index}>
              {Array.from({ length: 5 }, (_, cell) => <TableCell key={cell}><Skeleton className="h-5 w-20" /></TableCell>)}
            </TableRow>)}
            {rows.map(company => <CompanyRow key={company.id} company={company} />)}
          </TableBody>
        </Table>
        {!isLoading && filtered.length === 0 && (
          <div className="flex min-h-[126px] flex-col items-center justify-center px-4 py-4 text-center">
            <span className="flex size-8 items-center justify-center rounded-lg bg-[#EDF7EF] text-[#208653]"><Building2 className="size-4" /></span>
            <p className="mt-2 text-[11px] font-semibold">{query || filter !== "all" ? "Nenhuma empresa encontrada" : "Nenhuma empresa cadastrada"}</p>
            <p className="mt-1 text-[10px] text-[#94A398]">{query || filter !== "all" ? "Altere a pesquisa ou o filtro." : "Sua lista aparecerá após o primeiro cadastro."}</p>
            {!query && filter === "all" &&
              <Button variant="ghost" size="sm" onClick={onCreate} className="mt-1 h-7 text-[10px] text-[#0B804D] hover:bg-[#EAF6EE]">
                <CirclePlus className="size-3" /> Criar empresa
              </Button>}
          </div>
        )}
      </div>
      <div className="flex min-h-9 items-center justify-between px-4 py-2 sm:px-5">
        <span className="text-[10px] text-[#A0ADA2]">{filtered.length} {filtered.length === 1 ? "empresa" : "empresas"}</span>
        {filtered.length > 5 &&
          <Button variant="ghost" size="sm" onClick={() => setShowAll(value => !value)}
            className="h-7 rounded-md text-[10px] text-[#0C7C4C] hover:bg-[#EAF6EE]">
            {showAll ? "Mostrar menos" : "Ver mais"} <ArrowRight className="size-3" />
          </Button>}
      </div>
    </Card>
  )
}
