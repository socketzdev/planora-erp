import { useRef, useState, type FormEvent } from "react"
import { Building2, Check, Copy, Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { adminClient, AuthApiError } from "@/lib/auth-client"

export function CreateCompanyDialog({
  open, onOpenChange, onCreated, onAccessRevoked,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (companyName: string) => void
  onAccessRevoked: () => void
}) {
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [ownerEmail, setOwnerEmail] = useState("")
  const [ownerPhone, setOwnerPhone] = useState("")
  const [inviteLink, setInviteLink] = useState("")
  const [createdName, setCreatedName] = useState("")
  const [replayNotice, setReplayNotice] = useState(false)
  const [copied, setCopied] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const requestKey = useRef<string | null>(null)

  function changeOpen(next: boolean) {
    if (saving) return
    onOpenChange(next)
    if (!next) {
      setName("")
      setPhone("")
      if (createdName) onCreated(createdName)
      setCreatedName("")
      setReplayNotice(false)
      setInviteLink("")
      setCopied(false)
      setOwnerEmail("")
      setOwnerPhone("")
      setError("")
      requestKey.current = null
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError("")
    try {
      const key = requestKey.current ?? crypto.randomUUID()
      requestKey.current = key
      const owner = ownerEmail.trim() || ownerPhone.trim()
        ? { ownerEmail: ownerEmail.trim(), ownerPhone: ownerPhone.trim() } : undefined
      const result = await adminClient.createCompany(name.trim(), phone.trim(), key, owner)
      requestKey.current = null
      if (result.ownerInvitation) {
        setInviteLink(window.location.origin + "/#invite=" + result.ownerInvitation.token)
        setReplayNotice(false)
        setCreatedName(result.company.name)
      } else if (result.replayed && owner) {
        // Never retrieve or reconstruct the one-time bearer token after a replay.
        // Give the operator a safe recovery path instead of silently closing.
        setInviteLink("")
        setReplayNotice(true)
        setCreatedName(result.company.name)
      } else {
        onCreated(result.company.name)
        setName("")
        setPhone("")
        onOpenChange(false)
      }
    } catch (reason) {
      if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN"].includes(reason.code)) {
        onAccessRevoked()
      } else {
        setError(reason instanceof AuthApiError && reason.code === "IDEMPOTENCY_CONFLICT" ? "Os dados mudaram durante uma tentativa anterior. Feche e reabra o cadastro para iniciar outra solicitação." : reason instanceof Error ? reason.message : "Não foi possível criar a empresa.")
      }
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
        {createdName && (inviteLink || replayNotice) ? (
          <div className="space-y-4 px-7 pb-7 pt-5" role="status">
            <p className="text-[13px] font-semibold text-[#137748]">
              {replayNotice ? "Empresa já cadastrada" : "Empresa criada. Convite do proprietário preparado!"}
            </p>
            {replayNotice ? (
              <p className="text-[12px] leading-5 text-muted-foreground">
                A solicitação anterior já criou esta empresa. O link de convite só aparece na primeira resposta
                e não pode ser recuperado. Acesse Empresas → Estrutura → Equipe e permissões,
                revogue o convite pendente e gere outro para o proprietário.
              </p>
            ) : <>
              <p className="text-[12px] leading-5 text-muted-foreground">
                Copie e entregue este link diretamente ao responsável. Por segurança ele não será mostrado novamente.
                Para concluir o cadastro, o proprietário deverá confirmar um código enviado ao seu WhatsApp pela Meta.
              </p>
              <Input aria-label="Link de acesso do proprietário" readOnly value={inviteLink}
                onFocus={event => event.target.select()} className="text-xs" />
              <Button type="button" variant="outline" className="w-full" onClick={() => {
                void navigator.clipboard.writeText(inviteLink).then(() => setCopied(true))
                  .catch(() => setError("Não foi possível copiar. Selecione o link acima."))
              }}>
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                {copied ? "Link copiado" : "Copiar convite"}
              </Button>
            </>}
            {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
            <Button className="w-full bg-[#087d50] text-white hover:bg-[#066a43]"
              onClick={() => changeOpen(false)}>Concluir</Button>
          </div>
        ) : <form onSubmit={submit} className="space-y-4 px-7 pb-7 pt-5">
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
          <div className="space-y-2 rounded-xl border border-[#dcebe0] bg-[#fbfefc] p-3.5">
            <p className="text-[12px] font-semibold text-[#36483a]">Primeiro proprietário (opcional)</p>
            <p className="text-[11px] leading-5 text-muted-foreground">
              Preencha e-mail e WhatsApp para criar, junto com a empresa, um convite seguro para o responsável.
            </p>
            <Input type="email" aria-label="E-mail do primeiro proprietário" autoComplete="email"
              maxLength={254} placeholder="responsavel@restaurante.com"
              value={ownerEmail} onChange={event => setOwnerEmail(event.target.value)} disabled={saving}
              required={Boolean(ownerPhone)} />
            <Input type="tel" aria-label="WhatsApp do primeiro proprietário" autoComplete="tel"
              maxLength={40} placeholder="+5516999999999" pattern="\+[1-9][0-9]{9,14}"
              title="Use o formato internacional, exemplo +5516999999999"
              value={ownerPhone} onChange={event => setOwnerPhone(event.target.value)} disabled={saving}
              required={Boolean(ownerEmail)} />
          </div>
          <p className="text-[11px] leading-[1.6] text-[#95a198]">
            O espaço isolado será preparado automaticamente. Produtos, mesas e pedidos começam vazios; o sistema de atendimento será ativado em uma etapa posterior.
          </p>
          {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => changeOpen(false)} disabled={saving}
              className="h-10 rounded-xl border-[#e5ebe5] text-xs shadow-none">Cancelar</Button>
            <Button type="submit" disabled={saving} className="h-10 rounded-xl bg-[#087d50] px-5 text-xs text-white hover:bg-[#066a43]">
              <Plus className="size-4" /> {saving ? "Criando..." : "Criar empresa"}
            </Button>
          </div>
        </form>}
      </DialogContent>
    </Dialog>
  )
}
