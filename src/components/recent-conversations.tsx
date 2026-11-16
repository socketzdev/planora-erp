import { useMemo, useState } from "react"
import { ArrowUpRight, Building2, Search } from "lucide-react"
import type { AdminOverview } from "@/lib/auth-client"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

const formatDate = new Intl.DateTimeFormat("pt-BR",{day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"})

export function RecentConversations({ companies, onCompanies }: {
  companies: AdminOverview["companies"]
  onCompanies: () => void
}) {
  const [query, setQuery] = useState("")
  const rows=useMemo(()=>companies.filter(c=>c.name.toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR"))).slice(0,5),[companies,query])
  return (
    <Card id="companies-table" className="min-w-0 gap-0 scroll-mt-6 rounded-xl border-border/80 bg-card py-0 shadow-none">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 px-5 pb-0 pt-5">
        <div>
          <CardTitle className="text-[14px] font-semibold">Empresas recentes</CardTitle>
          <CardDescription className="mt-1.5 text-[12px]">Apenas os cinco cadastros mais recentes.</CardDescription>
        </div>
        <div className="relative min-w-0 sm:w-[180px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={e=>setQuery(e.target.value)}
            placeholder="Filtrar recentes..." aria-label="Filtrar empresas recentes" className="h-8 pl-8 text-[11px]" />
        </div>
      </CardHeader>
      <CardContent className="px-5 pb-4 pt-4">
        <Table className="min-w-[560px]">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="h-9 text-[11px]">Empresa</TableHead>
              <TableHead className="h-9 text-[11px]">Contato</TableHead>
              <TableHead className="h-9 text-[11px]">Criada em</TableHead>
              <TableHead className="h-9 text-[11px]">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(company=><TableRow key={company.id}>
              <TableCell className="py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-[#eaf5ed] text-[#137c4f]"><Building2 className="size-3.5" /></div>
                  <span className="max-w-[170px] truncate text-[12px] font-medium">{company.name}</span>
                </div>
              </TableCell>
              <TableCell className="py-2.5 text-[11px] text-muted-foreground">{company.phone || "Não informado"}</TableCell>
              <TableCell className="py-2.5 text-[11px] text-muted-foreground">{formatDate.format(company.createdAt)}</TableCell>
              <TableCell className="py-2.5">
                <Badge variant="outline" className={company.status==="active" ?
                    "border-[#cde8d6] bg-[#f1faf3] text-[10px] text-[#197a4c]" :
                    "border-border bg-muted text-[10px] text-muted-foreground"}>
                  <span className={company.status==="active"?"size-1.5 rounded-full bg-[#168451]":"size-1.5 rounded-full bg-muted-foreground"} />
                  {company.status==="active"?"Ativa":"Inativa"}
                </Badge>
              </TableCell>
            </TableRow>)}
          </TableBody>
        </Table>
        {rows.length===0&&(
          <div className="flex min-h-[175px] flex-col items-center justify-center gap-2 px-4 py-4 text-center text-muted-foreground">
            {!query && companies.length === 0 && (
              <img
                src="/illustrations/empty-companies.svg"
                alt=""
                aria-hidden="true"
                loading="lazy"
                decoding="async"
                className="h-[88px] w-[108px] object-contain opacity-90"
              />
            )}
            <p className="text-[12px] font-medium text-foreground">
              {query ? "Nenhuma empresa encontrada." : "Nenhuma empresa cadastrada"}
            </p>
            {!query && <p className="text-[12px]">Use o botão Criar empresa para começar.</p>}
          </div>
        )}
        <Button variant="ghost" size="sm" onClick={onCompanies}
          className="mt-3 h-8 px-1 text-[11px] text-[#147b4a] hover:bg-[#edf7f0]">
          Ver todas as empresas <ArrowUpRight className="size-3.5"/>
        </Button>
      </CardContent>
    </Card>
  )
}
