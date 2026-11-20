import { useState, type FormEvent } from "react"
import { Archive, ArrowLeft, Pencil, Plus } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { billingClient, type BillingPlan, type BillingPlanDraft } from "@/lib/auth-client"

const currency = (cents: number) => (cents / 100).toFixed(2).replace(".", ",")
function parseCurrency(value: string): number | null {
  const match = /^(\d{1,5})(?:[,.](\d{1,2}))?$/.exec(value.trim())
  if (!match) return null
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"))
}
type Draft = {
  code: string
  name: string
  monthly: string
  annual: string
  maxUsers: string
  maxTerminals: string
  locations: string
  benefits: string
}
const blank = (): Draft => ({
  code: "",name:"",monthly:"",annual:"",maxUsers:"4",maxTerminals:"1",
  locations:"1",benefits:"",
})
function asDraft(plan: BillingPlan): Draft {
  return {
    code:plan.code,name:plan.name,monthly:currency(plan.monthlyCents),
    annual:currency(plan.annualCents),maxUsers:String(plan.maxUsers),
    maxTerminals:String(plan.maxTerminals),locations:String(plan.locations),
    benefits:plan.features.join("\n"),
  }
}

export function PlanManager({
  open,onOpenChange,plans,onChanged,
}:{
  open:boolean
  onOpenChange:(value:boolean)=>void
  plans:BillingPlan[]
  onChanged:()=>void
}) {
  const [mode,setMode]=useState<"list"|"create"|"edit"|"archive">("list")
  const [draft,setDraft]=useState<Draft>(blank)
  const [original,setOriginal]=useState<BillingPlan|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")

  function change(name:keyof Draft,value:string) {
    setDraft(before=>({...before,[name]:value}))
  }
  function toList() {setError("");setMode("list");setOriginal(null)}
  function close(next:boolean) {
    if (busy) return
    if (!next) toList()
    onOpenChange(next)
  }
  function beginCreate() {setDraft(blank());setOriginal(null);setError("");setMode("create")}
  function beginEdit(plan:BillingPlan) {
    setDraft(asDraft(plan));setOriginal(plan);setError("");setMode("edit")
  }
  function beginArchive(plan:BillingPlan) {
    setOriginal(plan);setError("");setMode("archive")
  }
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const monthlyCents=parseCurrency(draft.monthly)
    const annualCents=parseCurrency(draft.annual)
    const maxUsers=Number(draft.maxUsers)
    const maxTerminals=Number(draft.maxTerminals)
    const locations=Number(draft.locations)
    if (monthlyCents === null || annualCents === null ||
      ![maxUsers,maxTerminals,locations].every(Number.isSafeInteger)) {
      setError("Revise os valores e os limites. Utilize números inteiros para usuários e terminais.")
      return
    }
    const input:BillingPlanDraft={
      code:draft.code.trim().toLowerCase(),
      name:draft.name.trim(),
      monthlyCents,annualCents,maxUsers,maxTerminals,locations,
      features:draft.benefits.split("\n").map(s=>s.trim()).filter(Boolean),
    }
    setBusy(true);setError("")
    try {
      await billingClient.savePlan(input,original?.version)
      onChanged()
      toList()
    } catch(reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar.")
    } finally {setBusy(false)}
  }
  async function confirmArchive() {
    if (!original || busy) return
    setBusy(true);setError("")
    try {
      await billingClient.archivePlan(original.code,original.version)
      onChanged()
      toList()
    } catch(reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível arquivar.")
    } finally {setBusy(false)}
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[560px]">
        <div className="space-y-1 pr-7">
          {mode !== "list" && (
            <Button type="button" variant="ghost" size="sm" className="-ml-2 mb-1"
              onClick={toList} disabled={busy}>
              <ArrowLeft className="size-3.5"/> Voltar
            </Button>
          )}
          <DialogTitle className="text-[18px] tracking-[-.025em]">
            {mode==="list"?"Gerenciar planos":mode==="create"?"Novo plano":
              mode==="archive"?"Arquivar plano":"Editar plano"}
          </DialogTitle>
          <DialogDescription className="text-[12px] leading-relaxed">
            {mode==="list"?"Edite preços e recursos sem alterar contratos antigos.":
              mode==="archive"?"Novas ativações serão impedidas. Licenças existentes permanecem válidas.":
              "As alterações criam uma nova versão do plano para futuras ativações."}
          </DialogDescription>
        </div>
        {mode==="list" && (
          <div className="space-y-3">
            <div className="divide-y divide-border rounded-xl border border-border/70">
              {plans.map(plan=>(
                <div key={plan.code} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-semibold">{plan.name}</span>
                      <span className="text-[10px] text-muted-foreground">v{plan.version}</span>
                      {plan.archived && <Badge variant="outline">Arquivado</Badge>}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(plan.monthlyCents/100)}/mês
                    </p>
                  </div>
                  {!plan.archived && <div className="flex gap-1">
                    <Button type="button" variant="outline" size="sm" onClick={()=>beginEdit(plan)}
                      aria-label={"Editar plano "+plan.name}><Pencil className="size-3.5"/> Editar</Button>
                    <Button type="button" variant="ghost" size="icon-sm" onClick={()=>beginArchive(plan)}
                      aria-label={"Arquivar plano "+plan.name}><Archive className="size-3.5"/></Button>
                  </div>}
                </div>
              ))}
            </div>
            <Button type="button" className="w-full" onClick={beginCreate}>
              <Plus className="size-4"/> Criar plano
            </Button>
          </div>
        )}
        {(mode==="create" || mode==="edit") && (
          <form onSubmit={event=>void submit(event)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-[11px] font-medium">
                Código estável
                <Input value={draft.code} onChange={e=>change("code",e.target.value)}
                  disabled={mode==="edit" || busy} placeholder="ex: premium" required maxLength={24}/>
              </label>
              <label className="space-y-1 text-[11px] font-medium">
                Nome comercial
                <Input value={draft.name} onChange={e=>change("name",e.target.value)}
                  disabled={busy} placeholder="Ex: Premium" required maxLength={50}/>
              </label>
              <label className="space-y-1 text-[11px] font-medium">
                Mensal (R$)
                <Input inputMode="decimal" value={draft.monthly} onChange={e=>change("monthly",e.target.value)}
                  disabled={busy} placeholder="149,90" required/>
              </label>
              <label className="space-y-1 text-[11px] font-medium">
                Anual à vista (R$)
                <Input inputMode="decimal" value={draft.annual} onChange={e=>change("annual",e.target.value)}
                  disabled={busy} placeholder="1499,00" required/>
              </label>
              <label className="space-y-1 text-[11px] font-medium">
                Usuários permitidos
                <Input type="number" min={1} max={500} value={draft.maxUsers}
                  disabled={busy} onChange={e=>change("maxUsers",e.target.value)} required/>
              </label>
              <label className="space-y-1 text-[11px] font-medium">
                Terminais
                <Input type="number" min={1} max={100} value={draft.maxTerminals}
                  disabled={busy} onChange={e=>change("maxTerminals",e.target.value)} required/>
              </label>
              <label className="space-y-1 text-[11px] font-medium">
                Estabelecimentos
                <Input type="number" min={1} max={25} value={draft.locations}
                  disabled={busy} onChange={e=>change("locations",e.target.value)} required/>
              </label>
            </div>
            <label className="block space-y-1 text-[11px] font-medium">
              Benefícios (um por linha, até 12)
              <textarea value={draft.benefits} onChange={e=>change("benefits",e.target.value)}
                disabled={busy} rows={5} required
                className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-[12px] leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring/40" />
            </label>
            {error && <p role="alert" className="text-[12px] text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={busy} onClick={toList}>Cancelar</Button>
              <Button type="submit" disabled={busy}>{busy?"Salvando...":"Salvar plano"}</Button>
            </div>
          </form>
        )}
        {mode==="archive" && (
          <div className="space-y-4">
            <p className="rounded-lg border border-border bg-muted/30 p-3 text-[12px]">
              Arquivar <strong>{original?.name}</strong>? O histórico e os contratos vinculados serão preservados.
            </p>
            {error && <p role="alert" className="text-[12px] text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={busy} onClick={toList}>Voltar</Button>
              <Button disabled={busy} onClick={()=>void confirmArchive()}>
                {busy?"Arquivando...":"Confirmar arquivamento"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
