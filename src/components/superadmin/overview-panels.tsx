import { useMemo, useState, type ReactNode } from "react"
import {
  Activity, ArrowRight, ArrowUpRight, Building2, CheckCircle2,
  CirclePlus, Search, Store, TrendingUp,
} from "lucide-react"
import { Area, AreaChart, CartesianGrid, XAxis } from "recharts"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { AdminOverview, Company } from "@/lib/auth-client"

const integer = new Intl.NumberFormat("pt-BR")
const dateFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" })
const chartConfig = {
  total: { label: "Total acumulado", color: "#219362" },
} satisfies ChartConfig

function PanelHeading({
  eyebrow, title, description, action,
}: { eyebrow?: string; title: string; description: string; action?: ReactNode }) {
  return (
    <CardHeader className="flex flex-row items-start justify-between gap-4 px-6 pb-0 pt-6">
      <div className="min-w-0">
        {eyebrow && <p className="mb-2 text-[10px] font-semibold tracking-[.12em] text-[#95A39A]">{eyebrow}</p>}
        <CardTitle className="text-[15px] font-semibold tracking-[-.035em] text-[#19251D]">{title}</CardTitle>
        <CardDescription className="mt-1.5 text-[12px] text-[#92A097]">{description}</CardDescription>
      </div>
      {action}
    </CardHeader>
  )
}

function Figure({ value, loading, className = "" }: { value: string; loading: boolean; className?: string }) {
  if (loading) return <Skeleton className="h-12 w-32 rounded-xl" />
  return <span className={"font-semibold tabular-nums tracking-[-.075em] " + className}>{value}</span>
}

export function OperationsBento({
  data, loading, onCompanies, onGrowth,
}: {
  data: AdminOverview | null
  loading: boolean
  onCompanies: () => void
  onGrowth: () => void
}) {
  const summary = data?.summary
  const pending = loading && !data
  const total = summary?.totalCompanies ?? 0
  const active = summary?.activeCompanies ?? 0
  const rate = total ? Math.round((active / total) * 100) : 0
  const created = summary?.newThisMonth ?? 0

  return (
    <section aria-label="Indicadores gerais" className="grid gap-4 lg:grid-cols-12">
      <Card className="relative isolate min-h-[282px] overflow-hidden rounded-[21px] border-[#E7EDE8] bg-[#FCFEFC] py-0 shadow-none lg:col-span-7">
        <div className="pointer-events-none absolute inset-y-0 right-0 -z-10 w-1/2 bg-[radial-gradient(ellipse_at_60%_38%,#DFF2E4_0%,#F8FCF9_55%,transparent_78%)]" />
        <div className="pointer-events-none absolute right-[-64px] top-[-100px] -z-10 size-[330px] rounded-full border border-[#D8EDE0]/70" />
        <div className="pointer-events-none absolute right-[-25px] top-[-62px] -z-10 size-[250px] rounded-full border border-[#CDE5D5]/65" />
        <CardHeader className="flex flex-row items-start justify-between gap-4 px-7 pb-0 pt-7">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-[#7D9586]">Visão da operação</p>
            <CardTitle className="mt-2 text-[16px] font-semibold tracking-[-.04em]">Empresas na Planora</CardTitle>
          </div>
          <Badge variant="outline" className="gap-1.5 border-[#DDECE1] bg-white/90 text-[10px] text-[#39865A]">
            <span className="size-1.5 rounded-full bg-[#22AB71]" /> Planora Food
          </Badge>
        </CardHeader>
        <CardContent className="flex flex-1 flex-col justify-end px-7 pb-7 pt-5">
          <Figure value={integer.format(total)} loading={pending} className="text-[68px] leading-none text-[#12251A] sm:text-[80px]" />
          <p className="mt-2 text-[12px] text-[#819488]">empresas cadastradas no ecossistema</p>
          <Separator className="my-6 w-[min(100%,440px)] bg-[#E4ECE6]" />
          <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
            <div>
              <p className="text-[10px] font-medium text-[#8EA094]">ATIVIDADE</p>
              <p className="mt-1 text-[14px] font-semibold tabular-nums text-[#243B2B]">{rate}% ativas</p>
            </div>
            <div>
              <p className="text-[10px] font-medium text-[#8EA094]">CADASTROS NO MÊS</p>
              <p className="mt-1 text-[14px] font-semibold tabular-nums text-[#243B2B]">{integer.format(created)}</p>
            </div>
            <Button variant="ghost" onClick={onCompanies} className="ml-auto h-9 rounded-lg px-2 text-xs font-medium text-[#087C4B] hover:bg-[#EAF6EE] hover:text-[#087C4B]">
              Ver empresas <ArrowUpRight className="size-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1">
        <Card className="gap-0 rounded-[20px] border-[#E7ECE8] bg-white py-0 shadow-none">
          <CardHeader className="flex flex-row items-start justify-between gap-3 px-6 pb-0 pt-5">
            <div>
              <CardDescription className="text-[12px] font-medium text-[#829388]">Empresas ativas</CardDescription>
              <CardTitle className="mt-2 text-[11px] font-medium text-[#A0AFA5]">Negócios em operação</CardTitle>
            </div>
            <div className="flex size-9 items-center justify-center rounded-xl bg-[#EFF9F1] text-[#168759]">
              <CheckCircle2 className="size-[19px]" strokeWidth={1.7} />
            </div>
          </CardHeader>
          <CardContent className="flex items-end justify-between px-6 pb-5 pt-3">
            <Figure value={integer.format(active)} loading={pending} className="text-[41px] leading-none text-[#18291E]" />
            <Badge variant="success" className="mb-1">{rate}% do total</Badge>
          </CardContent>
        </Card>

        <Card className="gap-0 rounded-[20px] border-[#E7ECE8] bg-white py-0 shadow-none">
          <CardHeader className="flex flex-row items-start justify-between gap-3 px-6 pb-0 pt-5">
            <div>
              <CardDescription className="text-[12px] font-medium text-[#829388]">Novos cadastros</CardDescription>
              <CardTitle className="mt-2 text-[11px] font-medium text-[#A0AFA5]">Durante o mês atual</CardTitle>
            </div>
            <div className="flex size-9 items-center justify-center rounded-xl bg-[#F1F5F2] text-[#607F68]">
              <TrendingUp className="size-[19px]" strokeWidth={1.7} />
            </div>
          </CardHeader>
          <CardContent className="flex items-end justify-between px-6 pb-5 pt-3">
            <Figure value={integer.format(created)} loading={pending} className="text-[41px] leading-none text-[#18291E]" />
            <Button size="sm" variant="ghost" onClick={onGrowth}
              className="mb-0.5 h-7 rounded-md px-2 text-[11px] text-[#668474] hover:bg-[#F3F7F4]">Histórico <ArrowRight className="size-3.5" /></Button>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}

export function GrowthPanel({ data, loading, onCreate }: {
  data: AdminOverview | null
  loading: boolean
  onCreate: () => void
}) {
  const [months, setMonths] = useState("6")
  const points = (data?.trend ?? []).slice(-Number(months))
  const hasData = (data?.summary.totalCompanies ?? 0) > 0
  return (
    <Card id="growth-chart" className="min-w-0 gap-0 rounded-[20px] border-[#E7ECE8] bg-white py-0 shadow-none">
      <PanelHeading eyebrow="ANÁLISE" title="Evolução de empresas" description="Cadastros acumulados ao longo do tempo"
        action={<Tabs value={months} onValueChange={setMonths}>
          <TabsList className="h-8 bg-[#F4F7F4]">
            <TabsTrigger value="6" className="h-6 px-3 text-[11px]">6 meses</TabsTrigger>
            <TabsTrigger value="12" className="h-6 px-3 text-[11px]">12 meses</TabsTrigger>
          </TabsList>
        </Tabs>} />
      <CardContent className="px-6 pb-6 pt-5">
        {loading && !data ? (
          <div className="space-y-6"><Skeleton className="h-10 w-28" /><Skeleton className="h-[250px] w-full rounded-lg" /></div>
        ) : hasData ? (
          <>
            <div className="flex items-baseline gap-3">
              <span className="text-[36px] font-semibold tracking-[-.065em] tabular-nums">{integer.format(data?.summary.totalCompanies ?? 0)}</span>
              <Badge variant="success"><Activity className="size-3" /> empresas</Badge>
            </div>
            <ChartContainer config={chartConfig} className="mt-3 h-[290px] w-full">
              <AreaChart accessibilityLayer data={points} margin={{ top: 18, right: 10, left: 10, bottom: 3 }}>
                <defs>
                  <linearGradient id="planora-overview-gradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#76C99A" stopOpacity={0.32} />
                    <stop offset="96%" stopColor="#E9F7EE" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#E8EFEA" strokeDasharray="3 6" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tickMargin={15}
                  tick={{ fill: "#97A49A", fontSize: 11 }} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Area dataKey="total" name="Empresas" type="monotone" stroke="#219362"
                  strokeWidth={2.5} fill="url(#planora-overview-gradient)" fillOpacity={1} dot={{ r: 3, strokeWidth: 2, fill: "#fff" }} activeDot={{ r: 5 }} />
              </AreaChart>
            </ChartContainer>
          </>
        ) : (
          <div className="flex min-h-[305px] flex-col items-center justify-center rounded-xl border border-dashed border-[#DBE8DE] bg-[#FCFEFC] px-6 text-center">
            <div className="relative mb-5 flex size-16 items-center justify-center rounded-2xl border border-[#DFEEE3] bg-[#F1F9F3] text-[#3A9B66]">
              <Activity className="size-7" strokeWidth={1.5} />
              <span className="absolute -right-1 -top-1 size-3 rounded-full border-[3px] border-white bg-[#92D4A7]" />
            </div>
            <p className="text-[14px] font-semibold text-[#21382A]">Sem histórico de empresas</p>
            <p className="mt-2 max-w-[270px] text-[12px] leading-5 text-[#96A79B]">
              O gráfico será preenchido automaticamente após o primeiro cadastro.
            </p>
            <Button variant="outline" size="sm" onClick={onCreate}
              className="mt-5 rounded-lg border-[#DCEBE0] text-[11px] text-[#197A50] shadow-none hover:bg-[#EFF8F1]">
              <CirclePlus className="size-3.5" /> Cadastrar empresa
            </Button>
          </div>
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
  const summary = data?.summary
  const total = summary?.totalCompanies ?? 0
  const active = summary?.activeCompanies ?? 0
  const percent = total ? Math.round(active / total * 100) : 0
  return (
    <Card className="min-w-0 gap-0 rounded-[20px] border-[#E7ECE8] bg-white py-0 shadow-none">
      <PanelHeading eyebrow="ECOSSISTEMA" title="Plataformas" description="Produtos disponíveis na Planora"
        action={<Badge variant="outline" className="border-[#E4EDE6] bg-[#F9FBF9] text-[10px] text-[#658071]">01 produto</Badge>} />
      <CardContent className="px-6 pb-6 pt-6">
        <div className="flex items-center gap-3 rounded-[15px] border border-[#E7EEE9] bg-[#FBFDFB] p-4">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-[#E7F4EB] text-[#178351]">
            <Store className="size-[21px]" strokeWidth={1.65} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-[#23342A]">Planora Food</p>
            <p className="mt-1 text-[11px] text-[#97A89D]">Restaurantes e delivery</p>
          </div>
          <Badge variant="success">Disponível</Badge>
        </div>
        <div className="mt-7 flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] text-[#91A197]">Empresas na plataforma</p>
            {loading && !data ? <Skeleton className="mt-2 h-9 w-14" /> :
              <p className="mt-1 text-[30px] font-semibold tracking-[-.06em] tabular-nums text-[#1D3024]">{integer.format(total)}</p>}
          </div>
          <Badge variant="outline" className="mb-1 border-[#DCEBE0] text-[#698674]">{percent}% ativas</Badge>
        </div>
        <Progress value={percent} className="mt-4 h-[7px]" aria-label={"Porcentagem de empresas ativas: " + percent + "%"} />
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-[#F7FAF8] px-4 py-3">
            <span className="text-[10px] text-[#93A39A]">Ativas</span>
            <p className="mt-1 text-[18px] font-semibold tabular-nums">{integer.format(active)}</p>
          </div>
          <div className="rounded-xl bg-[#F7FAF8] px-4 py-3">
            <span className="text-[10px] text-[#93A39A]">Inativas</span>
            <p className="mt-1 text-[18px] font-semibold tabular-nums">{integer.format(summary?.inactiveCompanies ?? 0)}</p>
          </div>
        </div>
        <Separator className="my-5 bg-[#EEF2EE]" />
        <Button variant="ghost" onClick={onCompanies} className="h-9 w-full justify-between rounded-lg px-2 text-[12px] text-[#197D50] hover:bg-[#F1F8F3] hover:text-[#197D50]">
          Explorar empresas <ArrowUpRight className="size-4" />
        </Button>
      </CardContent>
    </Card>
  )
}

function CompanyRow({ company }: { company: Company }) {
  return (
    <TableRow>
      <TableCell>
        <div className="flex items-center gap-3">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-[#E3EEE5] bg-[#F1F8F3] text-[#36875A]">
            <Building2 className="size-[15px]" />
          </div>
          <span className="max-w-[230px] truncate text-[12px] font-semibold text-[#23372A]">{company.name}</span>
        </div>
      </TableCell>
      <TableCell className="text-[12px] text-[#7B8E80]">Planora Food</TableCell>
      <TableCell className="text-[12px] text-[#7B8E80]">{dateFormat.format(company.createdAt)}</TableCell>
      <TableCell>
        <Badge variant={company.status === "active" ? "success" : "muted"} className="gap-1.5">
          <span className={"size-1.5 rounded-full " + (company.status === "active" ? "bg-emerald-500" : "bg-gray-400")} />
          {company.status === "active" ? "Ativa" : "Inativa"}
        </Badge>
      </TableCell>
      <TableCell className="text-[12px] text-[#7B8E80]">{company.phone || "Não informado"}</TableCell>
    </TableRow>
  )
}

export function CompaniesTable({
  data, loading, onCreate,
}: {
  data: AdminOverview | null
  loading: boolean
  onCreate: () => void
}) {
  const [query, setQuery] = useState("")
  const [status, setStatus] = useState("all")
  const [all, setAll] = useState(false)
  const companies = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("pt-BR")
    return (data?.companies ?? []).filter(company =>
      (status === "all" || status === company.status) &&
      (!normalized || company.name.toLocaleLowerCase("pt-BR").includes(normalized) || company.phone.includes(normalized))
    )
  }, [data, query, status])
  const visible = companies.slice(0, all ? 100 : 7)
  const emptyText = query.trim() || status !== "all" ? "Nenhum resultado encontrado" : "Nenhuma empresa cadastrada"
  return (
    <Card id="companies-table" className="gap-0 scroll-mt-5 rounded-[20px] border-[#E7ECE8] bg-white py-0 shadow-none">
      <CardHeader className="flex flex-col justify-between gap-4 px-6 pb-5 pt-6 md:flex-row md:items-center">
        <div>
          <CardTitle className="text-[15px] font-semibold tracking-[-.035em]">Empresas recentes</CardTitle>
          <CardDescription className="mt-1.5 text-[12px] text-[#96A59B]">Cadastros mais recentes no ecossistema Planora</CardDescription>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9DAC9F]" />
            <Input aria-label="Buscar empresas" placeholder="Buscar empresa..." value={query}
              onChange={event => { setQuery(event.target.value); setAll(false) }}
              className="h-9 w-full rounded-lg border-[#E6ECE7] bg-[#FCFDFC] pl-9 text-[12px] shadow-none sm:w-[220px]" />
          </div>
          <Select value={status} onValueChange={value => { setStatus(value); setAll(false) }}>
            <SelectTrigger aria-label="Filtrar empresas por status" className="h-9 w-full rounded-lg sm:w-[124px]">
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
      <div className="mx-6 overflow-hidden rounded-[13px] border border-[#EEF1EF]">
        <Table className="min-w-[720px]">
          <TableHeader className="bg-[#FAFCFA]">
            <TableRow className="hover:bg-transparent">
              <TableHead>EMPRESA</TableHead>
              <TableHead>PLATAFORMA</TableHead>
              <TableHead>CRIADA EM</TableHead>
              <TableHead>STATUS</TableHead>
              <TableHead>CONTATO</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && !data && [0,1,2].map(index => <TableRow key={index}>{[0,1,2,3,4].map(cell => <TableCell key={cell}><Skeleton className="h-5 w-24" /></TableCell>)}</TableRow>)}
            {visible.map(company => <CompanyRow key={company.id} company={company} />)}
          </TableBody>
        </Table>
        {!loading && companies.length === 0 && (
          <div className="flex min-h-[210px] flex-col items-center justify-center px-5 py-9 text-center">
            <div className="mb-3 flex size-11 items-center justify-center rounded-[14px] border border-[#E3EEE7] bg-[#F5FAF6] text-[#458C62]">
              <Building2 className="size-5" strokeWidth={1.7} />
            </div>
            <p className="text-[13px] font-semibold">{emptyText}</p>
            <p className="mt-1.5 max-w-[330px] text-[12px] leading-5 text-[#98A79B]">
              {query || status !== "all" ? "Tente outros termos ou altere o filtro." :
                "Adicione sua primeira empresa para começar a acompanhar os indicadores."}
            </p>
            {!query && status === "all" &&
              <Button size="sm" variant="outline" onClick={onCreate}
                className="mt-4 rounded-lg border-[#DDEBE0] text-[11px] text-[#197D50] shadow-none">
                <CirclePlus className="size-3.5" /> Criar empresa
              </Button>}
          </div>
        )}
      </div>
      <CardFooter className="flex items-center justify-between px-6 py-4">
        <span className="text-[11px] text-[#9CAC9E]">
          {companies.length > 0 ? "Mostrando " + visible.length + " de " + companies.length + " empresas recentes" : "Dados atualizados pela plataforma"}
        </span>
        {companies.length > 7 && <Button variant="ghost" size="sm" onClick={() => setAll(previous => !previous)}
          className="h-8 rounded-md text-[11px] text-[#187D50]">
          {all ? "Ver menos" : "Ver mais"} <ArrowRight className="size-3.5" />
        </Button>}
      </CardFooter>
    </Card>
  )
}
