import { useEffect, useId, useRef, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { adminClient, AuthApiError, billingClient, type BillingSubscription, type Company } from "@/lib/auth-client"
import type { CompanyAction } from "./company-actions-menu"

type Props = {
  company: Company
  action: CompanyAction
  onClose: () => void
  onCompleted: (message: string) => void
  onAccessRevoked: () => void
}

export function CompanyActionDialog({ company, action, onClose, onCompleted, onAccessRevoked }: Props) {
  const [name, setName] = useState("")
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const [license, setLicense] = useState<BillingSubscription | null>(null)
  const [checkingLicense, setCheckingLicense] = useState(action === "suspend")
  const submitting = useRef(false)
  const requestKey = useRef<string | null>(null)
  const nameInput = useId()
  const active = company.status === "active"
  const deleting = action === "delete"
  const suspending = action === "suspend"

  useEffect(() => {
    if (!suspending) return
    let current = true
    adminClient.companyDetails(company.id).then(({ details }) => {
      if (current) setLicense(details.subscription)
    }).catch(reason => {
      if (!current) return
      if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "MFA_ENROLLMENT_REQUIRED"].includes(reason.code)) {
        onAccessRevoked()
      } else {
        setError(reason instanceof Error ? reason.message : "Não foi possível consultar a licença.")
      }
    }).finally(() => { if (current) setCheckingLicense(false) })
    return () => { current = false }
  }, [company.id, suspending, onAccessRevoked])

  const eligibleLicense = license?.canWrite && license.source !== "gateway" ? license.planCode : null
  const canConfirm = deleting ? !active && name === company.name : suspending ? Boolean(eligibleLicense) : true
  const title = deleting ? "Excluir empresa definitivamente?" : suspending ? "Suspender licença?"
    : active ? "Desativar empresa?" : "Ativar empresa?"

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canConfirm || submitting.current) return
    submitting.current = true
    setSaving(true)
    setError("")
    try {
      if (deleting) {
        await adminClient.deleteCompany(company.id, name)
      } else if (suspending) {
        if (!eligibleLicense) return
        requestKey.current ??= crypto.randomUUID()
        await billingClient.change(company.id, eligibleLicense, "suspend", requestKey.current)
      } else {
        await adminClient.setCompanyStatus(company.id, active ? "inactive" : "active")
      }
      onCompleted(deleting ? "Empresa excluída." : suspending ? "Licença suspensa."
        : active ? "Empresa desativada." : "Empresa ativada.")
    } catch (reason) {
      if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "MFA_ENROLLMENT_REQUIRED"].includes(reason.code)) {
        onAccessRevoked()
      } else {
        setError(reason instanceof Error ? reason.message : "Não foi possível concluir a ação.")
      }
    } finally {
      submitting.current = false
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !submitting.current) onClose() }}>
      <DialogContent className="max-w-md rounded-2xl p-5 sm:p-6" showCloseButton={!saving}
        data-company-delete-dialog={deleting ? "" : undefined}>
        <DialogTitle className="pr-8 text-[18px] font-semibold">{title}</DialogTitle>
        <DialogDescription className="[overflow-wrap:anywhere]">
          {!deleting && <><strong className="text-foreground">{company.name}</strong><br /></>}
          {deleting
            ? "A exclusão é permanente. Empresas com faturas, contratos de pagamento ou histórico de caixa precisam ser preservadas."
            : suspending
              ? "Os recursos da licença são bloqueados imediatamente. O cadastro, o plano e os dados da empresa são mantidos."
              : active
                ? "O cadastro ficará inativo e o acesso dos membros será bloqueado."
                : "O cadastro será reativado com os vínculos existentes."}
        </DialogDescription>
        <form className="space-y-3" onSubmit={event => void confirm(event)}>
          {deleting && <>
            {active && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              Desative a empresa antes de excluir.
            </p>}
            <label htmlFor={nameInput} className="block text-sm font-medium [overflow-wrap:anywhere]">
              Digite <strong className="select-all">{company.name}</strong> para confirmar
            </label>
            <Input id={nameInput} value={name} autoComplete="off" autoCapitalize="off"
              spellCheck={false} placeholder="Nome exato da empresa" disabled={saving}
              onChange={event => { setName(event.target.value); setError("") }} className="h-11 text-base sm:text-sm" />
          </>}
          {checkingLicense && <p role="status" className="text-sm text-muted-foreground">Consultando a licença…</p>}
          {suspending && !checkingLicense && !eligibleLicense && !error && <p role="status" className="text-sm text-muted-foreground">
            {license?.source === "gateway" ? "Essa licença é gerenciada pelo provedor de pagamento."
              : "A empresa precisa estar ativa e ter uma licença vigente para suspender."}
          </p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button type="button" variant="outline" className="min-h-11 md:min-h-9" disabled={saving} onClick={onClose}>Cancelar</Button>
            <Button type="submit" variant={deleting ? "destructive" : "default"} className="min-h-11 md:min-h-9" disabled={saving || !canConfirm}>
              {saving ? "Salvando..." : deleting ? "Excluir definitivamente" : suspending ? "Suspender licença" : "Confirmar"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
