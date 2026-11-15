import { useState, type FormEvent } from "react"
import { Building2, Check, Plus, Store } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { adminClient } from "@/lib/auth-client"

export function CreateCompanyDialog({
  open, onOpenChange, onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (companyName: string) => void
}) {
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  function changeOpen(next: boolean) {
    if (saving) return
    onOpenChange(next)
    if (!next) setError("")
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError("")
    try {
      const result = await adminClient.createCompany(name.trim(), phone.trim())
      onCreated(result.company.name)
      setName("")
      setPhone("")
      onOpenChange(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível criar a empresa.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-[475px] gap-0 rounded-[23px] border-[#e8ede8] bg-white p-0 shadow-[0_24px_80px_rgba(9,44,22,.15)]">
        <div className="px-7 pb-5 pt-7">
          <div className="mb-5 flex size-12 items-center justify-center rounded-[15px] border border-[#d9f0e1] bg-[#eff9f2] text-[#078452]">
            <Building2 className="size-6" strokeWidth={1.6} />
          </div>
          <DialogTitle className="text-[23px] font-semibold tracking-[-.055em]">Criar empresa</DialogTitle>
          <DialogDescription className="mt-1.5 max-w-[350px] text-xs leading-5 text-[#89978c]">
            Adicione um novo negócio à sua plataforma com as informações essenciais.
          </DialogDescription>
        </div>
        <Separator className="bg-[#edf1ed]" />
        <form onSubmit={submit} className="space-y-4 px-7 pb-7 pt-5">
          <div className="space-y-1.5">
            <label htmlFor="company-name" className="text-xs font-semibold text-[#36483a]">Nome da empresa <span className="text-rose-500">*</span></label>
            <Input id="company-name" required autoFocus minLength={3} maxLength={100}
              placeholder="Ex.: Bella Pizza" value={name} onChange={event => setName(event.target.value)}
              disabled={saving}
              className="h-10 rounded-xl border-[#e2eae4] text-sm shadow-none focus-visible:ring-emerald-200/70" />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="company-phone" className="text-xs font-semibold text-[#36483a]">
              Telefone <span className="font-normal text-[#a3aca4]">(opcional)</span>
            </label>
            <Input id="company-phone" type="tel" autoComplete="tel" maxLength={25} inputMode="tel"
              placeholder="(17) 99999-9999" value={phone} onChange={event => setPhone(event.target.value)}
              disabled={saving}
              className="h-10 rounded-xl border-[#e2eae4] text-sm shadow-none focus-visible:ring-emerald-200/70" />
          </div>
          <div className="space-y-2">
            <span className="text-xs font-semibold text-[#36483a]">Plataforma</span>
            <div className="flex items-center gap-3 rounded-xl border border-[#e3ede5] bg-[#f8fbf9] p-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-[#e2f3e8] text-[#07834f]">
                <Store className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold">Planora Food</p>
                <p className="mt-1 text-[11px] text-[#9aa69d]">Restaurantes e delivery</p>
              </div>
              <Badge variant="success"><Check className="size-3" /> Selecionada</Badge>
            </div>
          </div>
          <p className="text-[11px] leading-[1.6] text-[#95a198]">
            O cadastro cria a empresa e seus indicadores. O provisionamento completo do sistema Food será implementado em outra etapa.
          </p>
          {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => changeOpen(false)} disabled={saving}
              className="h-10 rounded-xl border-[#e5ebe5] text-xs shadow-none">Cancelar</Button>
            <Button type="submit" disabled={saving} className="h-10 rounded-xl bg-[#087d50] px-5 text-xs text-white hover:bg-[#066a43]">
              <Plus className="size-4" /> {saving ? "Criando..." : "Criar empresa"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
