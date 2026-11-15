import { useMemo, useState, type FormEvent } from "react"
import { Building2, Plus, Search } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeading } from "@/components/shared/page-heading"
import { useDemoStore } from "@/lib/demo-store"
import { normalizeSlug } from "@/lib/format"

function CreateCompanyDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const addCompany = useDemoStore((state) => state.addCompany)
  const [name, setName] = useState("")
  const [slug, setSlug] = useState("")
  const [slugEdited, setSlugEdited] = useState(false)
  const [phone, setPhone] = useState("")
  const [error, setError] = useState<string | null>(null)

  function reset() {
    setName("")
    setSlug("")
    setSlugEdited(false)
    setPhone("")
    setError(null)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = addCompany({ name, slug, phone })
    if (!result.ok) {
      setError(result.message)
      return
    }
    reset()
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) reset(); onOpenChange(nextOpen) }}>
      <DialogContent className="max-w-[480px] rounded-[24px] p-7">
        <DialogHeader className="mb-2 text-left">
          <div className="mb-3 flex size-11 items-center justify-center rounded-2xl bg-[#eff6ed] text-[#6e9e6d]">
            <Building2 className="size-5" />
          </div>
          <DialogTitle className="text-[20px] tracking-tight">Nova empresa</DialogTitle>
          <DialogDescription className="pt-1 text-[12px] leading-5">
            Cadastro demonstrativo local. Nenhuma empresa real será provisionada.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="company-name">Nome da empresa</Label>
            <Input
              id="company-name"
              placeholder="Ex.: Restaurante Aurora"
              value={name}
              onChange={(e) => {
                const value = e.target.value
                setName(value)
                if (!slugEdited) setSlug(normalizeSlug(value))
                setError(null)
              }}
              autoFocus
              required
              maxLength={90}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="company-slug">Identificador</Label>
            <Input
              id="company-slug"
              placeholder="restaurante-aurora"
              value={slug}
              onChange={(e) => { setSlug(normalizeSlug(e.target.value)); setSlugEdited(true); setError(null) }}
              maxLength={48}
              required
            />
            <p className="text-[11px] text-[#9ca49c]">Identificador único para uso futuro em URLs.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="company-phone">Telefone com DDD</Label>
            <Input
              id="company-phone"
              type="tel"
              placeholder="(11) 99999-0000"
              value={phone}
              onChange={(e) => { setPhone(e.target.value); setError(null) }}
              maxLength={22}
              required
            />
          </div>
          <div className="rounded-xl border border-[#eaf0e9] bg-[#f9fbf8] px-4 py-3 text-[11px] leading-5 text-[#738374]">
            Produto inicial: <strong>Planora Food</strong>. Outros módulos serão habilitados quando estiverem implementados.
          </div>
          {error && <p className="text-xs font-medium text-red-600" role="alert">{error}</p>}
          <DialogFooter className="gap-2 pt-1 sm:gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit">Criar cadastro</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function CompaniesPage() {
  const companies = useDemoStore((state) => state.companies)
  const [query, setQuery] = useState("")
  const [createOpen, setCreateOpen] = useState(false)
  const filtered = useMemo(
    () => companies.filter((company) =>
      `${company.name} ${company.slug} ${company.phone}`.toLowerCase().includes(query.toLowerCase()),
    ),
    [companies, query],
  )

  return (
    <>
      <PageHeading
        eyebrow="Superadmin / Cadastro"
        title="Empresas"
        description="Cadastros organizados, sem campos desnecessários. Esta versão mantém os dados exclusivamente neste navegador."
        action={
          <Button className="rounded-xl" onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" />
            Nova empresa
          </Button>
        }
      />
      <div className="planora-surface overflow-hidden rounded-[22px]">
        <div className="flex flex-col justify-between gap-4 border-b border-[#f0f1ef] px-5 py-5 sm:flex-row sm:items-center sm:px-6">
          <div>
            <h2 className="text-[14px] font-semibold">Diretório de empresas</h2>
            <p className="mt-1 text-[12px] text-[#9ba39b]">
              {companies.length} {companies.length === 1 ? "cadastro" : "cadastros"} no modo local
            </p>
          </div>
          <div className="relative w-full sm:w-[260px]">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9ca49b]" />
            <Input
              aria-label="Buscar empresas"
              placeholder="Buscar empresa..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="rounded-xl pl-9"
            />
          </div>
        </div>
        {filtered.length > 0 ? (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-[#fafbfa]">
                  <TableHead className="pl-6">Empresa</TableHead>
                  <TableHead>Telefone</TableHead>
                  <TableHead>Produto</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="pr-6 text-right">Cadastro</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((company) => (
                  <TableRow key={company.id} className="h-[74px]">
                    <TableCell className="pl-6">
                      <div className="flex items-center gap-3">
                        <span className="flex size-9 items-center justify-center rounded-xl bg-[#f2f5f1] text-[#6c906b]">
                          <Building2 className="size-4" />
                        </span>
                        <div>
                          <p className="text-[12px] font-semibold text-[#353d35]">{company.name}</p>
                          <p className="mt-1 text-[11px] text-[#9ba39b]">{company.slug}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-[12px] text-[#7d867d]">{company.phone}</TableCell>
                    <TableCell className="text-[12px] text-[#7d867d]">Planora Food</TableCell>
                    <TableCell><Badge variant="secondary" className="rounded-full text-[10px]">Demonstração</Badge></TableCell>
                    <TableCell className="pr-6 text-right text-[11px] text-[#9da69d]">
                      {new Date(company.createdAt).toLocaleDateString("pt-BR")}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <EmptyState
            title={query ? "Nenhuma empresa encontrada" : "Sem empresas cadastradas"}
            description={query ? "Experimente buscar por outro nome ou identificador." : "Crie seu primeiro cadastro demonstrativo para começar."}
            action={!query ? <Button variant="outline" onClick={() => setCreateOpen(true)}>Criar empresa</Button> : undefined}
          />
        )}
      </div>
      <CreateCompanyDialog open={createOpen} onOpenChange={setCreateOpen} />
    </>
  )
}
