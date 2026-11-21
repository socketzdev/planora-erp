import { useEffect, useState } from "react"
import { Building2, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, CirclePause, Download, Layers3, MessageCircle, Pencil, Phone, Plus, Power, RefreshCw, Search } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { adminClient, AuthApiError, type AdminOverview, type Company, type CompanyList } from "@/lib/auth-client"
import { whatsappChatUrl } from "@/lib/integration-links"
import { CompanyIsolationDialog } from "./company-isolation-dialog"
import { EditCompanyDialog } from "./edit-company-dialog"

type CompanyStatusFilter = "all" | "active" | "inactive"
const formatDate = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
})
const formatNumber = new Intl.NumberFormat("pt-BR")

export function CompaniesPage({
  onCreate,
  onOpenDetails,
  summary,
  onAccessRevoked,
  onUpdated,
  refreshKey,
  readOnly = false,
}: {
  onCreate: () => void
  onOpenDetails: (companyId: string) => void
  summary: AdminOverview["summary"] | null
  onAccessRevoked: () => void
  onUpdated: () => void
  refreshKey: number
  readOnly?: boolean
}) {
  const [query, setQuery] = useState("")
  const [debouncedQuery, setDebouncedQuery] = useState("")
  const [status, setStatus] = useState<CompanyStatusFilter>("all")
  const [page, setPage] = useState(1)
  const [data, setData] = useState<CompanyList | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [reload, setReload] = useState(0)
  const [pending, setPending] = useState<Company | null>(null)
  const [detailsCompany, setDetailsCompany] = useState<Company | null>(null)
  const [editing, setEditing] = useState<Company | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQuery(query.trim()), 250)
    return () => window.clearTimeout(id)
  }, [query])

  useEffect(() => {
    let current = true
    setLoading(true)
    adminClient.listCompanies({ search: debouncedQuery, status, page, limit: 20 })
      .then(result => {
        if (!current) return
        setData(result)
        if (result.page !== page) setPage(result.page)
        setError("")
      })
      .catch(reason => {
        if (!current) return
        if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN"].includes(reason.code)) {
          onAccessRevoked()
          return
        }
        setData(null)
        setError(reason instanceof Error ? reason.message : "Não foi possível listar as empresas.")
      })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [debouncedQuery, status, page, reload, refreshKey, onAccessRevoked])

  function changeQuery(value: string) {
    setQuery(value)
    setPage(1)
  }

  function changeStatus(value: CompanyStatusFilter) {
    setStatus(value)
    setPage(1)
  }

  async function confirmStatus() {
    if (!pending || saving) return
    setSaving(true)
    setError("")
    try {
      await adminClient.setCompanyStatus(pending.id, pending.status === "active" ? "inactive" : "active")
      setPending(null)
      onUpdated()
    } catch (reason) {
      if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN"].includes(reason.code)) {
        onAccessRevoked()
      } else {
        setError(reason instanceof Error ? reason.message : "Não foi possível atualizar o status.")
      }
      setPending(null)
    } finally {
      setSaving(false)
    }
  }

  const first = data && data.total ? (data.page - 1) * data.limit + 1 : 0
  const last = data ? Math.min(data.page * data.limit, data.total) : 0
  const exportParams = new URLSearchParams()
  if (debouncedQuery) exportParams.set("search", debouncedQuery)
  if (status !== "all") exportParams.set("status", status)
  const exportUrl = "/api/admin/companies/export.csv" + (exportParams.size ? "?" + exportParams.toString() : "")

  // Global figures come from the authenticated overview, not the paginated
  // company list. Never present a partial page or filtered count as a KPI.
  const companyMetrics = [
    { key: "total", label: "Total de empresas", value: summary?.totalCompanies ?? null,
      icon: Building2, iconClass: "bg-[#e6f4e9] text-[#167a4b]" },
    { key: "active", label: "Ativas", value: summary?.activeCompanies ?? null,
      icon: CheckCircle2, iconClass: "bg-[#e4f7e9] text-[#16814e]" },
    { key: "inactive", label: "Inativas", value: summary?.inactiveCompanies ?? null,
      icon: CirclePause, iconClass: "bg-[#f1f2f3] text-[#66716b]" },
    { key: "ready", label: "Estruturas prontas",
      value: summary ? Math.max(0, summary.totalCompanies - summary.notConfiguredCompanies) : null,
      icon: Layers3, iconClass: "bg-[#edf6ed] text-[#348455]" },
  ]

  return (
    <section className="min-w-0 space-y-5 sm:space-y-6"
      aria-label="Gerenciamento de empresas" data-planora-ios-page="companies">
      <header data-planora-company-hero="true"
        className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="mb-2 hidden text-[11px] font-semibold uppercase tracking-[.13em] text-[#88958c] md:block">
            Superadmin / Gestão
          </p>
          <h1 className="text-[28px] font-bold tracking-[-.05em] text-[#17251c] sm:text-[30px]">Empresas</h1>
          <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-[#68776c]">
            Gerencie cadastros, acompanhe os status e configure cada empresa.
          </p>
        </div>
        {!readOnly && (
          <Button type="button" size="sm" onClick={onCreate}
            className="h-11 w-full shrink-0 gap-2 rounded-[13px] bg-[#087d45] px-5 text-[13px] font-semibold text-white shadow-[0_4px_12px_rgba(4,115,60,.13)] hover:bg-[#076c3c] sm:w-auto">
            <Plus className="size-4" aria-hidden="true" />
            Criar empresa
          </Button>
        )}
      </header>

      <section data-planora-company-metrics="true" aria-label="Indicadores de empresas"
        className="grid min-w-0 grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        {companyMetrics.map(metric => (
          <article key={metric.key} data-planora-company-stat={metric.key}
            className="flex min-w-0 items-start gap-2.5 rounded-[18px] border border-[#e7eee8] bg-white p-3 shadow-[0_3px_16px_rgba(34,56,39,.035)] sm:gap-3 sm:rounded-[19px] sm:p-4 md:justify-between md:gap-2 md:rounded-xl md:border-border/80 md:px-4 md:py-4 md:shadow-none">
            <span className={"flex size-9 shrink-0 items-center justify-center rounded-xl sm:size-11 md:order-2 md:size-8 md:rounded-lg md:bg-[#edf7ef] md:text-[#207e4d] " + metric.iconClass}>
              <metric.icon className="size-[18px] sm:size-5 md:size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 md:order-1 md:space-y-2">
              <p className="text-[11px] font-medium leading-4 text-[#748078] sm:text-[12px] md:text-[11px] md:font-normal md:leading-normal md:text-muted-foreground">
                {metric.label}
              </p>
              <p className="mt-1 text-[23px] font-bold leading-none tracking-[-.05em] tabular-nums text-[#1d3024] sm:text-[29px] md:mt-2 md:text-[24px] md:font-semibold md:leading-normal md:tracking-tight md:text-foreground"
                aria-label={metric.value === null ? metric.label + ": dados indisponíveis" : metric.label + ": " + formatNumber.format(metric.value)}>
                {metric.value === null ? "—" : formatNumber.format(metric.value)}
              </p>
            </div>
          </article>
        ))}
      </section>

      <Card data-planora-company-directory="true"
        className="min-w-0 gap-0 overflow-hidden rounded-[21px] border-[#e5ebe6] bg-white py-0 shadow-[0_6px_28px_rgba(25,46,30,.045)]">
        <CardHeader className="flex min-w-0 flex-row flex-wrap items-center justify-between gap-3 border-b border-[#edf1ed] px-3.5 py-4 sm:px-5 sm:py-5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="hidden size-11 shrink-0 items-center justify-center rounded-[14px] bg-[#eaf7ed] text-[#13804c] sm:flex">
              <Building2 className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[16px] font-semibold tracking-[-.03em] text-[#1d2b21]">
                Todas as empresas
              </h2>
              <CardDescription className="mt-0.5 hidden text-[12px] leading-5 sm:block">
                Encontre, filtre e gerencie seus cadastros.
              </CardDescription>
              {data && (
                <p data-planora-company-count="true" aria-live="polite"
                  className="mt-0.5 text-[11px] font-medium tabular-nums text-[#7b867d]">
                  {data.total} {data.total === 1 ? "empresa encontrada" : "empresas encontradas"}
                </p>
              )}
            </div>
          </div>
          <div data-planora-company-tools="true" className="flex shrink-0 items-center gap-2">
            <Button asChild variant="outline" size="sm"
              className="h-11 min-w-11 gap-2 rounded-[11px] border-[#e2e8e3] bg-white px-2.5 text-[12px] font-medium shadow-none md:h-10 md:min-w-10 sm:px-3">
              <a href={exportUrl} download="planora-empresas.csv" aria-label="Exportar empresas em CSV">
                <Download className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Exportar CSV</span>
              </a>
            </Button>
            <Button type="button" variant="outline" size="icon-sm"
              onClick={onUpdated}
              className="size-11 rounded-[11px] border-[#e2e8e3] bg-white shadow-none md:size-10"
              disabled={loading} aria-label="Atualizar empresas">
              <RefreshCw className={loading ? "size-4 animate-spin" : "size-4"} aria-hidden="true" />
            </Button>
          </div>
        </CardHeader>

        <CardContent className="min-w-0 space-y-4 px-3.5 pb-4 pt-4 sm:px-5 sm:pb-5">
          <div data-planora-company-toolbar="true"
            className="grid min-w-0 grid-cols-1 gap-2.5 md:grid-cols-[minmax(0,1fr)_190px]">
            <div className="relative min-w-0">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#79867c]" aria-hidden="true" />
              <Input value={query} onChange={event => changeQuery(event.target.value)}
                placeholder="Buscar empresas pelo nome..." aria-label="Buscar empresas"
                maxLength={100}
                className="h-11 w-full rounded-xl border-[#e0e8e1] bg-[#fbfcfb] pl-10 pr-3 text-[13px] shadow-none focus-visible:bg-white" />
            </div>
            <Select value={status} onValueChange={value => changeStatus(value as CompanyStatusFilter)}>
              <SelectTrigger aria-label="Filtrar por status"
                className="h-11 w-full min-w-0 rounded-xl border-[#e0e8e1] bg-[#fbfcfb] px-3 text-[12px] shadow-none">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os status</SelectItem>
                <SelectItem value="active">Ativas</SelectItem>
                <SelectItem value="inactive">Inativas</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {error && <p role="alert" className="rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-[12px] text-destructive">{error}</p>}

          {/* iOS grouped cards: all values and actions are backed by real company data. */}
          <div className="space-y-3 md:hidden" data-planora-company-mobile-list="true">
            {data?.companies.map(company => (
              <article key={company.id} data-company-mobile-row="true"
                onClick={event => {
                  if (!(event.target as HTMLElement).closest("button,a,input,select,textarea")) onOpenDetails(company.id)
                }}
                className="group relative min-w-0 overflow-hidden rounded-[19px] border border-[#e5ebe5] bg-white shadow-[0_4px_16px_rgba(20,35,25,.045)] transition-colors hover:border-[#bedec5] hover:bg-[#fbfefb]">
                <button type="button" onClick={() => onOpenDetails(company.id)}
                  aria-label={"Abrir detalhes de " + company.name}
                  data-company-card-open className="absolute inset-0 z-0 cursor-pointer rounded-[19px] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#16814e]"/>
                <div className="flex w-full min-w-0 items-center gap-3 px-3.5 py-3.5 text-left">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-[13px] bg-[#e4f7e9] text-[#16814e]">
                    <Building2 className="size-[21px]" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[14px] font-semibold leading-5 text-[#1b2b20]">
                      {company.name}
                    </span>
                    <span className="mt-0.5 block break-words text-[11px] text-[#839087]">
                      {company.phone || "Telefone não informado"}
                    </span>
                  </span>
                  <Badge variant="outline" className={company.status === "active"
                    ? "shrink-0 rounded-full border-[#c9f0d6] bg-[#e9faef] text-[11px] font-semibold text-[#13804b]"
                    : "shrink-0 rounded-full border-[#e4e6e4] bg-[#f2f3f3] text-[11px] text-[#657069]"}>
                    <span aria-hidden="true" className={company.status === "active"
                      ? "size-1.5 rounded-full bg-[#13a259]" : "size-1.5 rounded-full bg-[#9aa39c]"} />
                    {company.status === "active" ? "Ativa" : "Inativa"}
                  </Badge>
                </div>
                <div data-planora-company-metadata="true"
                  className="space-y-2.5 border-t border-[#f0f3ef] px-3.5 py-3 text-[12px] text-[#617166]">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <CalendarDays className="size-4 shrink-0 text-[#7f8f83]" aria-hidden="true" />
                    <span className="min-w-0">Cadastro: {formatDate.format(company.createdAt)} (UTC)</span>
                  </div>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Layers3 className="size-4 shrink-0 text-[#7f8f83]" aria-hidden="true" />
                    <span className="min-w-0 break-words">
                      {company.setupStatus === "ready" ? "Estrutura preparada" : "Não configurado"}
                    </span>
                  </div>
                </div>
                <div data-planora-company-mobile-actions="true"
                  className={"relative z-10 grid grid-cols-2 gap-2 border-t border-[#eff2ee] px-3 py-3 min-[390px]:grid-cols-3 " +
                    (whatsappChatUrl(company.phone) ? "min-[390px]:grid-cols-2" : "")}>
                  {whatsappChatUrl(company.phone) && (
                    <Button asChild variant="outline" size="sm"
                      className="h-11 w-full min-w-0 gap-1.5 rounded-xl border-[#e0e8e1] bg-white text-[11px] font-medium shadow-none">
                      <a href={whatsappChatUrl(company.phone) ?? undefined} target="_blank" rel="noopener noreferrer"
                        aria-label={"Conversar com " + company.name + " no WhatsApp"}>
                        <MessageCircle className="size-3.5" aria-hidden="true" /> WhatsApp
                      </a>
                    </Button>
                  )}
                  {!readOnly && (
                    <Button type="button" variant="outline" size="sm"
                      className="h-11 w-full min-w-0 gap-1.5 rounded-xl border-[#e0e8e1] bg-white text-[11px] font-medium shadow-none"
                      onClick={() => setEditing(company)} aria-label={"Editar " + company.name}>
                      <Pencil className="size-3.5" aria-hidden="true" /> Editar
                    </Button>
                  )}
                  <Button type="button" variant="outline" size="sm"
                    className={"h-11 w-full min-w-0 gap-1.5 rounded-xl border-[#e0e8e1] bg-white text-[11px] font-medium shadow-none " +
                      (readOnly && !whatsappChatUrl(company.phone) ? "col-span-2 min-[390px]:col-span-3" : "")}
                    onClick={() => setDetailsCompany(company)} aria-label={"Ver estrutura de " + company.name}>
                    <Layers3 className="size-3.5" aria-hidden="true" /> Estrutura
                  </Button>
                  {!readOnly && (
                    <Button type="button" variant="outline" size="sm"
                      className={"h-11 w-full min-w-0 gap-1.5 rounded-xl text-[11px] font-medium shadow-none " +
                        (company.status === "active"
                          ? "border-[#eddfdf] bg-[#fffafa] text-[#aa4c4c] hover:bg-[#fff3f3] "
                          : "border-[#d4ecda] bg-[#f4fbf5] text-[#167a49] hover:bg-[#e9f7ed] ") +
                        (!whatsappChatUrl(company.phone) ? "col-span-2 min-[390px]:col-span-1" : "")}
                      data-planora-company-status-action="true"
                      data-company-action={company.status === "active" ? "deactivate" : "activate"}
                      disabled={saving} onClick={() => setPending(company)}
                      aria-label={(company.status === "active" ? "Desativar " : "Ativar ") + company.name}>
                      <Power className="size-3.5" aria-hidden="true" />
                      {company.status === "active" ? "Desativar" : "Ativar"}
                    </Button>
                  )}
                </div>
              </article>
            ))}
          </div>

          <div className="hidden overflow-hidden rounded-[15px] border border-[#e8eee9] md:block"
            data-planora-company-desktop-table="true">
            <Table className="min-w-[740px]">
              <TableHeader className="bg-[#f7f9f7]">
                <TableRow className="border-[#e7eee8] hover:bg-transparent">
                  <TableHead className="w-[25%] pl-4 text-[11px] font-semibold text-[#6b7c6e]">Empresa</TableHead>
                  <TableHead className="w-[17%] text-[11px] font-semibold text-[#6b7c6e]">Contato</TableHead>
                  <TableHead className="w-[16%] text-[11px] font-semibold text-[#6b7c6e]">Cadastro (UTC)</TableHead>
                  <TableHead className="w-[11%] text-[11px] font-semibold text-[#6b7c6e]">Status</TableHead>
                  <TableHead className="w-[15%] text-[11px] font-semibold text-[#6b7c6e]">Ambiente</TableHead>
                  <TableHead className="w-[16%] pr-4 text-right text-[11px] font-semibold text-[#6b7c6e]">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.companies.map(company => (
                  <TableRow key={company.id}
                    onClick={event => {
                      if (!(event.target as HTMLElement).closest("button,a,input,select,textarea")) onOpenDetails(company.id)
                    }}
                    className="group relative cursor-pointer border-[#edf1ed] hover:bg-[#f5faf6]">
                    <TableCell className="py-3.5 pl-4 pr-2">
                      <button type="button" onClick={() => onOpenDetails(company.id)}
                        aria-label={"Abrir detalhes de " + company.name} data-company-row-open
                        className="absolute inset-0 z-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#16814e]"/>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-[#e5f7e9] text-[#14814c]">
                          <Building2 className="size-4" aria-hidden="true" />
                        </span>
                        <span className="pointer-events-none relative max-w-[220px] truncate text-[12px] font-semibold text-[#23362a] group-hover:text-[#13804e]">
                          {company.name}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-[12px] text-[#718076]">
                      {company.phone ? (
                        <span className="inline-flex items-center gap-1.5">
                          <Phone className="size-3.5 text-[#95a198]" aria-hidden="true" /> {company.phone}
                        </span>
                      ) : "Não informado"}
                    </TableCell>
                    <TableCell className="text-[12px] tabular-nums text-[#718076]">
                      {formatDate.format(company.createdAt)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={company.status === "active"
                        ? "gap-1.5 rounded-full border-[#ccefd7] bg-[#e9faee] text-[11px] font-semibold text-[#167a49]"
                        : "gap-1.5 rounded-full border-[#e4e7e5] bg-[#f2f4f2] text-[11px] text-[#657168]"}>
                        <span aria-hidden="true" className={company.status === "active"
                          ? "size-1.5 rounded-full bg-[#169f59]" : "size-1.5 rounded-full bg-[#97a298]"} />
                        {company.status === "active" ? "Ativa" : "Inativa"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <span className={company.setupStatus === "ready"
                        ? "inline-flex items-center gap-1.5 rounded-full bg-[#eff8f1] px-2 py-1 text-[11px] font-medium text-[#4a7656]"
                        : "inline-flex items-center gap-1.5 rounded-full bg-[#f2f3f3] px-2 py-1 text-[11px] text-[#6f7871]"}>
                        {company.setupStatus === "ready" ? "Estrutura preparada" : "Não configurado"}
                      </span>
                    </TableCell>
                    <TableCell className="relative z-10 pr-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {whatsappChatUrl(company.phone) && (
                          <Button asChild variant="outline" size="icon-sm"
                            className="size-9 rounded-[10px] border-[#e1e9e2] bg-white text-[#55725e] shadow-none hover:bg-[#f1f8f2]">
                            <a href={whatsappChatUrl(company.phone) ?? undefined}
                              target="_blank" rel="noopener noreferrer"
                              title="Abrir WhatsApp"
                              aria-label={"Conversar com " + company.name + " no WhatsApp"}>
                              <MessageCircle className="size-4" aria-hidden="true" />
                            </a>
                          </Button>
                        )}
                        {!readOnly && (
                          <Button type="button" variant="outline" size="icon-sm"
                            className="size-9 rounded-[10px] border-[#e1e9e2] bg-white text-[#485f4f] shadow-none hover:bg-[#f1f8f2]"
                            onClick={() => setEditing(company)} title="Editar empresa"
                            aria-label={"Editar " + company.name}>
                            <Pencil className="size-4" aria-hidden="true" />
                          </Button>
                        )}
                        <Button type="button" variant="outline" size="icon-sm"
                          className="size-9 rounded-[10px] border-[#e1e9e2] bg-white text-[#16804d] shadow-none hover:bg-[#f1f8f2]"
                          onClick={() => setDetailsCompany(company)} title="Ver estrutura"
                          aria-label={"Ver estrutura de " + company.name}>
                          <Layers3 className="size-4" aria-hidden="true" />
                        </Button>
                        {!readOnly && (
                          <Button type="button" variant="outline" size="icon-sm"
                            className={"size-9 rounded-[10px] shadow-none " + (company.status === "active"
                              ? "border-[#f3e4e4] bg-[#fff7f7] text-[#b24b4b] hover:bg-[#ffeded]"
                              : "border-[#d4ecda] bg-[#f4fbf5] text-[#16804d] hover:bg-[#e9f7ed]")}
                            disabled={saving} onClick={() => setPending(company)}
                            title={company.status === "active" ? "Desativar" : "Ativar"}
                            aria-label={(company.status === "active" ? "Desativar " : "Ativar ") + company.name}>
                            <Power className="size-4" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {!loading && data?.companies.length === 0 && (
            <div data-planora-company-empty="true"
              className="flex flex-col items-center rounded-[16px] border border-dashed border-[#dfe8e1] bg-[#fbfcfb] px-4 py-10 text-center">
              <span className="mb-3 flex size-11 items-center justify-center rounded-[14px] bg-[#edf6ef] text-[#42865a]">
                <Building2 className="size-5" aria-hidden="true" />
              </span>
              <p className="text-[13px] font-semibold">Nenhuma empresa encontrada.</p>
              <p className="mt-1 max-w-sm text-[12px] leading-5 text-muted-foreground">
                {query || status !== "all" ? "Tente outro termo ou filtro." : "Cadastre a primeira empresa para começar."}
              </p>
            </div>
          )}
          {loading && (
            <p className="py-3 text-center text-[12px] text-muted-foreground" role="status">
              Carregando empresas...
            </p>
          )}

          <div data-planora-company-footer="true"
            className="flex min-w-0 flex-col items-center justify-between gap-3 rounded-[14px] bg-[#f8faf9] px-3 py-3 sm:flex-row sm:px-4">
            <p className="text-center text-[12px] text-muted-foreground sm:text-left" aria-live="polite">
              {data ? "Exibindo " + first + "–" + last + " de " + data.total + " empresas" : "Carregando..."}
            </p>
            <nav data-planora-company-pagination="true" aria-label="Paginação de empresas"
              className="flex min-w-0 items-center gap-2">
              <Button variant="outline" size="sm"
                className="h-9 rounded-[10px] border-[#dfe7e0] bg-white px-3 text-[12px] shadow-none"
                disabled={loading || page <= 1}
                onClick={() => setPage(value => Math.max(1, value - 1))} aria-label="Página anterior">
                <ChevronLeft className="size-4" aria-hidden="true" /> Anterior
              </Button>
              <span className="inline-flex min-w-11 items-center justify-center gap-1.5 text-center text-[11px] font-medium tabular-nums text-[#66756c]">
                <strong className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#0a8049] text-[12px] font-semibold text-white">
                  {data?.page ?? page}
                </strong>
                <span className="hidden sm:inline">de {data?.pages ?? 1}</span>
              </span>
              <Button variant="outline" size="sm"
                className="h-9 rounded-[10px] border-[#dfe7e0] bg-white px-3 text-[12px] shadow-none"
                disabled={loading || !data || page >= data.pages}
                onClick={() => setPage(value => value + 1)} aria-label="Próxima página">
                Próxima <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            </nav>
          </div>
        </CardContent>
      </Card>

      {!readOnly && <EditCompanyDialog company={editing} onClose={() => setEditing(null)}
        onAccessRevoked={onAccessRevoked} onUpdated={() => { setReload(value => value + 1); onUpdated() }} />}
      <CompanyIsolationDialog company={detailsCompany} readOnly={readOnly} onClose={() => setDetailsCompany(null)} onAccessRevoked={onAccessRevoked} onUpdated={() => { setReload(value => value + 1); onUpdated() }} />

      {!readOnly && <Dialog open={!!pending} onOpenChange={open => { if (!open && !saving) setPending(null) }}>
        <DialogContent className="max-w-md">
          <DialogTitle>{pending?.status === "active" ? "Desativar empresa?" : "Ativar empresa?"}</DialogTitle>
          <DialogDescription>
            {pending?.name} ficará {pending?.status === "active" ? "inativa" : "ativa"}.
            O histórico de cadastro será mantido.
          </DialogDescription>
          <div className="flex justify-end gap-2 pt-3">
            <Button variant="outline" onClick={() => setPending(null)} disabled={saving}>Cancelar</Button>
            <Button onClick={() => void confirmStatus()} disabled={saving}>
              {saving ? "Salvando..." : "Confirmar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>}
    </section>
  )
}
