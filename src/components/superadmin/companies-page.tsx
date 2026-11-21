import { useEffect, useState } from "react"
import { Building2, ChevronLeft, ChevronRight, Download, MessageCircle, Pencil, RefreshCw, Search } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { adminClient, AuthApiError, type Company, type CompanyList } from "@/lib/auth-client"
import { whatsappChatUrl } from "@/lib/integration-links"
import { CompanyIsolationDialog } from "./company-isolation-dialog"
import { EditCompanyDialog } from "./edit-company-dialog"

type CompanyStatusFilter = "all" | "active" | "inactive"
const formatDate = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
})

export function CompaniesPage({
  onCreate,
  onOpenDetails,
  onAccessRevoked,
  onUpdated,
  refreshKey,
  readOnly = false,
}: {
  onCreate: () => void
  onOpenDetails: (companyId: string) => void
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

  return (
    <section className="space-y-4" aria-label="Gerenciamento de empresas" data-planora-ios-page="companies">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Empresas</h1>
          <p className="mt-1 text-sm text-muted-foreground">Gerencie cadastros e acompanhe a configuração de cada empresa.</p>
        </div>
        {!readOnly && <Button size="sm" onClick={onCreate}>Criar empresa</Button>}
      </div>
      <Card className="min-w-0 gap-0 rounded-xl border-border/80 bg-card py-0 shadow-none">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-5">
          <div>
            <h2 className="text-[14px] font-semibold">Todas as empresas</h2>
            <CardDescription className="mt-1 text-[12px]">Busca e paginação diretamente no banco de dados.</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm" className="h-8 text-[11px]">
              <a href={exportUrl} download="planora-empresas.csv" aria-label="Exportar empresas em CSV">
                <Download className="size-3.5" /> Exportar CSV
              </a>
            </Button>
            <Button variant="outline" size="icon-sm" onClick={() => setReload(value => value + 1)}
              disabled={loading} aria-label="Atualizar empresas">
              <RefreshCw className={loading ? "size-4 animate-spin" : "size-4"} />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 px-5 pb-5 pt-1">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={query} onChange={event => changeQuery(event.target.value)}
                placeholder="Buscar empresas pelo nome..." aria-label="Buscar empresas"
                maxLength={100} className="h-9 pl-9 text-[12px]" />
            </div>
            <Select value={status} onValueChange={value => changeStatus(value as CompanyStatusFilter)}>
              <SelectTrigger aria-label="Filtrar por status" className="h-9 w-full text-[12px] sm:w-[170px]">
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

          {/* iPhone-only grouped rows. Desktop table and actions remain unchanged. */}
          <div className="space-y-2.5 md:hidden" data-planora-company-mobile-list="true">
            {data?.companies.map(company => (
              <article key={company.id} data-company-mobile-row="true"
                className="min-w-0 overflow-hidden rounded-[18px] border border-[#e9e9ed] bg-white">
                <div className="flex min-w-0 items-start gap-3 px-3.5 pb-3 pt-3.5">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-[#e9f6ed] text-[#147b4a]">
                    <Building2 className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <button type="button" onClick={() => onOpenDetails(company.id)}
                      aria-label={"Abrir detalhes de " + company.name}
                      className="block w-full text-left text-[15px] font-semibold leading-5 text-[#1c1c1e] [overflow-wrap:anywhere] focus-visible:rounded focus-visible:outline-2 focus-visible:outline-[#278257]">
                      {company.name}
                    </button>
                    <p className="mt-1 text-[12px] text-[#797981]">{company.phone || "Sem telefone informado"}</p>
                  </div>
                  <Badge variant="outline" className={company.status === "active"
                    ? "shrink-0 border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "shrink-0 border-border bg-muted text-muted-foreground"}>
                    {company.status === "active" ? "Ativa" : "Inativa"}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-3 border-y border-[#f0f0f2] bg-[#fafafa] px-3.5 py-2.5 text-[11px]">
                  <div className="min-w-0">
                    <p className="text-[#8e8e93]">Cadastro (UTC)</p>
                    <p className="mt-0.5 font-medium text-[#3a3a3c]">{formatDate.format(company.createdAt)}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[#8e8e93]">Ambiente</p>
                    <p className="mt-0.5 font-medium text-[#3a3a3c]">
                      {company.setupStatus === "ready" ? "Estrutura preparada" : "Não configurado"}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 px-3 py-3">
                  {whatsappChatUrl(company.phone) && (
                    <Button asChild variant="outline" size="sm" className="h-10 rounded-xl text-[12px]">
                      <a href={whatsappChatUrl(company.phone) ?? undefined} target="_blank" rel="noopener noreferrer"
                        aria-label={"Conversar com " + company.name + " no WhatsApp"}>
                        <MessageCircle className="size-4" /> WhatsApp
                      </a>
                    </Button>
                  )}
                  {!readOnly && (
                    <Button type="button" variant="outline" size="sm" className="h-10 rounded-xl text-[12px]"
                      onClick={() => setEditing(company)} aria-label={"Editar " + company.name}>
                      <Pencil className="size-4" /> Editar
                    </Button>
                  )}
                  <Button type="button" variant="outline" size="sm" className="h-10 rounded-xl text-[12px]"
                    onClick={() => setDetailsCompany(company)} aria-label={"Ver estrutura de " + company.name}>
                    Estrutura
                  </Button>
                  {!readOnly && (
                    <Button type="button" variant="outline" size="sm" className="h-10 rounded-xl text-[12px]"
                      disabled={saving} onClick={() => setPending(company)}
                      aria-label={(company.status === "active" ? "Desativar " : "Ativar ") + company.name}>
                      {company.status === "active" ? "Desativar" : "Ativar"}
                    </Button>
                  )}
                </div>
              </article>
            ))}
          </div>

          <div className="hidden md:block" data-planora-company-desktop-table="true">
          <Table className="min-w-[740px]">
            <TableHeader>
              <TableRow>
                <TableHead>Empresa</TableHead>
                <TableHead>Contato</TableHead>
                <TableHead>Cadastro (UTC)</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Ambiente</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.companies.map(company => (
                <TableRow key={company.id}>
                  <TableCell>
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex size-8 items-center justify-center rounded-md bg-[#e5f3e8] text-[#147b4a]">
                        <Building2 className="size-4" />
                      </span>
                      <button type="button" onClick={() => onOpenDetails(company.id)}
                          aria-label={"Abrir detalhes de " + company.name}
                          className="max-w-[230px] truncate text-left font-medium text-foreground underline-offset-4 transition-colors hover:text-[#13804e] hover:underline focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b9a67]">
                          {company.name}
                        </button>
                    </div>
                  </TableCell>
                  <TableCell className="text-[12px] text-muted-foreground">{company.phone || "Não informado"}</TableCell>
                  <TableCell className="text-[12px] text-muted-foreground">{formatDate.format(company.createdAt)}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={company.status === "active"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-border bg-muted text-muted-foreground"}>
                      {company.status === "active" ? "Ativa" : "Inativa"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-[12px] text-muted-foreground">
                    {company.setupStatus === "ready" ? "Estrutura preparada" : "Não configurado"}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      {whatsappChatUrl(company.phone) && (
                        <Button asChild variant="outline" size="sm" className="h-8 text-[11px]">
                          <a href={whatsappChatUrl(company.phone) ?? undefined} target="_blank" rel="noopener noreferrer"
                            aria-label={"Conversar com " + company.name + " no WhatsApp"}>
                            <MessageCircle className="size-3.5" /> WhatsApp
                          </a>
                        </Button>
                      )}
                      {!readOnly && <Button type="button" variant="outline" size="sm" className="h-8 text-[11px]"
                        onClick={() => setEditing(company)} aria-label={"Editar " + company.name}>
                        <Pencil className="size-3.5" /> Editar
                      </Button>}
                      <Button type="button" variant="ghost" size="sm"
                        className="h-8 text-[11px] text-[#156a43] hover:bg-[#eff7f1] hover:text-[#156a43]"
                        onClick={() => setDetailsCompany(company)} aria-label={"Ver estrutura de " + company.name}>
                        Estrutura
                      </Button>
                      {!readOnly && <Button type="button" variant="outline" size="sm" className="h-8 text-[11px]"
                        disabled={saving} onClick={() => setPending(company)}>
                        {company.status === "active" ? "Desativar" : "Ativar"}
                      </Button>}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>

          {!loading && data?.companies.length === 0 && (
            <div className="py-10 text-center">
              <p className="text-[13px] font-medium">Nenhuma empresa encontrada.</p>
              <p className="mt-1 text-[12px] text-muted-foreground">
                {query || status !== "all" ? "Tente outro termo ou filtro." : "Cadastre a primeira empresa para começar."}
              </p>
            </div>
          )}
          {loading && <p className="py-3 text-center text-[12px] text-muted-foreground" role="status">Carregando empresas...</p>}

          <div className="flex flex-col items-center justify-between gap-3 border-t border-border/70 pt-4 sm:flex-row">
            <p className="text-[12px] text-muted-foreground" aria-live="polite">
              {data ? "Exibindo " + first + "–" + last + " de " + data.total + " empresas" : "Carregando..."}
            </p>
            <div data-planora-company-pagination="true" className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={loading || page <= 1}
                onClick={() => setPage(value => Math.max(1, value - 1))} aria-label="Página anterior">
                <ChevronLeft className="size-4" /> Anterior
              </Button>
              <span className="min-w-16 text-center text-[12px] tabular-nums">
                {data?.page ?? page} / {data?.pages ?? 1}
              </span>
              <Button variant="outline" size="sm" disabled={loading || !data || page >= data.pages}
                onClick={() => setPage(value => value + 1)} aria-label="Próxima página">
                Próxima <ChevronRight className="size-4" />
              </Button>
            </div>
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
