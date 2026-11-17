import { useEffect, useState, type FormEvent } from "react"
import { Building2, Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { adminClient, AuthApiError, type Company } from "@/lib/auth-client"

type Props = {
  company: Company | null
  onClose: () => void
  onUpdated: (company: Company) => void
  onAccessRevoked: () => void
}

/** Edit only public company identity fields; status has its own confirmation. */
export function EditCompanyDialog({ company, onClose, onUpdated, onAccessRevoked }: Props) {
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    setName(company?.name ?? "")
    setPhone(company?.phone ?? "")
    setError("")
  }, [company?.id, company?.name, company?.phone])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!company || saving) return
    const normalizedName = name.trim().replace(/\s+/g, " ")
    const normalizedPhone = phone.trim()
    if (normalizedName.length < 3 || normalizedName.length > 100) {
      setError("Informe um nome entre 3 e 100 caracteres.")
      return
    }
    if (normalizedPhone && !/^[+\d()\s-]{8,25}$/.test(normalizedPhone)) {
      setError("Telefone inválido. Utilize DDD e até 25 caracteres.")
      return
    }
    if (normalizedName === company.name && normalizedPhone === company.phone) {
      onClose()
      return
    }
    setSaving(true)
    setError("")
    try {
      const result = await adminClient.updateCompany(company.id, { name: normalizedName, phone: normalizedPhone })
      onUpdated(result.company)
      onClose()
    } catch (reason) {
      if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN"].includes(reason.code)) {
        onAccessRevoked()
      } else {
        setError(reason instanceof Error ? reason.message : "Não foi possível salvar a empresa.")
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={company !== null} onOpenChange={open => { if (!open && !saving) onClose() }}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-[470px] gap-4 rounded-2xl border-border bg-white p-6 shadow-xl">
        <div className="space-y-2 pr-8">
          <span className="flex size-11 items-center justify-center rounded-xl border border-[#d9ebdd] bg-[#f1f8f2] text-[#176f43]">
            <Building2 className="size-5" aria-hidden="true" />
          </span>
          <DialogTitle className="pt-2 text-xl font-semibold tracking-tight">Editar empresa</DialogTitle>
          <DialogDescription>Atualize os dados do cadastro sem alterar os usuários ou o ambiente isolado.</DialogDescription>
        </div>
        <form onSubmit={event => void submit(event)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="edit-company-name" className="text-xs font-medium">Nome da empresa</label>
            <Input id="edit-company-name" autoFocus required minLength={3} maxLength={100} value={name}
              onChange={event => setName(event.target.value)} disabled={saving} className="h-10" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="edit-company-phone" className="text-xs font-medium">Telefone (opcional)</label>
            <Input id="edit-company-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={25}
              placeholder="(17) 99999-9999" value={phone}
              onChange={event => setPhone(event.target.value)} disabled={saving} className="h-10" />
            <p className="text-[11px] text-muted-foreground">Apague o número para remover o contato do cadastro.</p>
          </div>
          {error && <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs text-destructive">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
            <Button type="submit" disabled={saving}>
              <Pencil className="size-4" aria-hidden="true" />
              {saving ? "Salvando..." : "Salvar alterações"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
