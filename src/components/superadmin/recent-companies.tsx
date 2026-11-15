import { useMemo, useState } from "react"
import { ArrowRight, Building2, Search, Store } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { AdminOverview, Company } from "@/lib/auth-client"

const dateFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" })

function CompanyRow({ company }: { company: Company }) {
  return (
    <TableRow className="h-12 border-border">
      <TableCell className="py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-[#EBF7EF] text-[#208557]">
            <Store className="size-4" strokeWidth={1.8} />
          </div>
          <span className="max-w-[250px] truncate text-[13px] font-semibold text-foreground">{company.name}</span>
        </div>
      </TableCell>
      <TableCell className="py-2 text-[13px] text-muted-foreground">Planora Food</TableCell>
      <TableCell className="py-2 text-[13px] text-muted-foreground">{dateFormat.format(company.createdAt)}</TableCell>
      <TableCell className="py-2">
        <Badge variant={company.status === "active" ? "success" : "muted"} className="gap-1.5 rounded-md px-2 py-1 text-[11px]">
          <span className={"size-1.5 rounded-full " + (company.status === "active" ? "bg-[#2CA674]" : "bg-[#A1ADA3]")} />
          {company.status === "active" ? "Ativa" : "Inativa"}
        </Badge>
      </TableCell>
      <TableCell className="py-2 text-[13px] text-muted-foreground">{company.phone || "Não informado"}</TableCell>
    </TableRow>
  )
}

export function RecentCompanies({ data }: { data: AdminOverview }) {
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("all")
  const [expanded, setExpanded] = useState(false)
  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("pt-BR")
    return data.companies.filter(company =>
      (status === "all" || company.status === status) &&
      (!term || company.name.toLocaleLowerCase("pt-BR").includes(term) || company.phone.includes(term))
    )
  }, [data.companies, search, status])
  const visible = filtered.slice(0, expanded ? 100 : 6)

  return (
    <Card id="companies-table" className="gap-0 scroll-mt-5 overflow-hidden rounded-2xl border-border bg-card py-0 shadow-none">
      <CardHeader className="flex flex-col gap-4 px-5 pb-4 pt-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <CardTitle className="text-[15px] font-semibold tracking-[-.025em] text-foreground">Empresas recentes</CardTitle>
          <CardDescription className="mt-1.5 text-[12px] text-muted-foreground">Últimos cadastros da plataforma</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:w-[220px] sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#9AA99C]" />
            <Input aria-label="Buscar empresas" value={search} onChange={event => { setSearch(event.target.value); setExpanded(false) }}
              placeholder="Pesquisar empresa..." className="h-9 rounded-lg border-input bg-background pl-9 text-[12px] shadow-none" />
          </div>
          <Select value={status} onValueChange={value => { setStatus(value); setExpanded(false) }}>
            <SelectTrigger aria-label="Filtrar status" className="h-9 w-[110px] rounded-lg text-[12px]">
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
      <div className="mx-5 overflow-hidden rounded-xl border border-border sm:mx-6">
        <Table className="min-w-[690px]">
          <TableHeader className="bg-muted/50">
            <TableRow className="hover:bg-transparent">
              <TableHead className="h-10 text-[12px] font-medium">Empresa</TableHead>
              <TableHead className="h-10 text-[12px] font-medium">Produto</TableHead>
              <TableHead className="h-10 text-[12px] font-medium">Criada em</TableHead>
              <TableHead className="h-10 text-[12px] font-medium">Status</TableHead>
              <TableHead className="h-10 text-[12px] font-medium">Contato</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map(company => <CompanyRow key={company.id} company={company} />)}
          </TableBody>
        </Table>
        {filtered.length === 0 && (
          <div className="flex min-h-32 flex-col items-center justify-center px-5 py-6 text-center">
            <Building2 className="size-5 text-[#8AAB94]" />
            <p className="mt-3 text-[12px] font-semibold text-foreground">Nenhuma empresa encontrada</p>
            <p className="mt-1 text-[12px] text-muted-foreground">Tente buscar por outro nome ou alterar o filtro.</p>
          </div>
        )}
      </div>
      <div className="flex min-h-12 items-center justify-between px-5 py-3 sm:px-6">
        <p className="text-[12px] text-muted-foreground">Exibindo {visible.length} de {filtered.length} empresas listadas</p>
        {filtered.length > 6 &&
          <Button variant="ghost" size="sm" onClick={() => setExpanded(value => !value)}
            className="h-8 rounded-lg text-[12px] font-medium text-primary hover:bg-accent">
            {expanded ? "Ver menos" : "Ver mais"} <ArrowRight className="size-3.5" />
          </Button>}
      </div>
    </Card>
  )
}
