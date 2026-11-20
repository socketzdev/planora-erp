import { useEffect, useState } from "react"
import { ArrowRight, Check, CircleAlert, Clock3, CreditCard, RefreshCw, Search, ShieldCheck, Sparkles, XCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PlanManager } from "./plan-manager"
import { Skeleton } from "@/components/ui/skeleton"
import {
  AuthApiError, billingClient,
  type BillingAction, type BillingOverview, type BillingPlanCode, type BillingSubscription,
} from "@/lib/auth-client"

const brl = (cents: number) => new Intl.NumberFormat("pt-BR", {
  style: "currency", currency: "BRL",
}).format(cents / 100)

const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" })

const labels: Record<BillingSubscription["status"], string> = {
  unassigned: "Sem plano", trialing: "Teste grátis", active: "Ativa",
  past_due: "Em atraso", grace: "Prazo adicional", suspended: "Suspensa",
  canceled: "Cancelada", company_inactive: "Empresa inativa",
}

type CompanyRow = BillingOverview["companies"][number]
type PendingChange = {
  company: CompanyRow
  plan: BillingPlanCode
  action: BillingAction | 'grace'
  key: string
}

export function BillingPage({ readOnly, onAccessRevoked }: {
  readOnly: boolean
  onAccessRevoked: () => void
}) {
  const [data, setData] = useState<BillingOverview | null>(null)
  const [search, setSearch] = useState("")
  const [debounced, setDebounced] = useState("")
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [pending, setPending] = useState<PendingChange | null>(null)
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState("")
  const [manageOpen, setManageOpen] = useState(false)

  useEffect(() => {
    const id = window.setTimeout(() => { setDebounced(search); setPage(1) }, 250)
    return () => window.clearTimeout(id)
  }, [search])

  useEffect(() => {
    let alive = true
    setLoading(true)
    billingClient.overview(debounced, page)
      .then(result => {
        if (!alive) return
        setData(result)
        setError("")
      })
      .catch(reason => {
        if (!alive) return
        if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN", "MFA_ENROLLMENT_REQUIRED"].includes(reason.code)) {
          onAccessRevoked()
          return
        }
        setError(reason instanceof Error ? reason.message : "Não foi possível carregar as assinaturas.")
      })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [debounced, page, revision, onAccessRevoked])

  function requestChange(company: CompanyRow, plan: BillingPlanCode, action: BillingAction | 'grace') {
    if (readOnly || saving) return
    setActionError("")
    setPending({ company, plan, action, key: crypto.randomUUID() })
  }

  async function confirmChange() {
    if (!pending || readOnly || saving) return
    setSaving(true)
    setActionError("")
    try {
      if (pending.action === 'grace') {
        await billingClient.extendGrace(pending.company.id, pending.key)
      } else {
        await billingClient.change(pending.company.id, pending.plan, pending.action, pending.key)
      }
      const verb = pending.action === "trial" ? "Teste iniciado" :
        pending.action === "courtesy" ? "Licença de cortesia concedida" :
        pending.action === "grace" ? "Prazo de recuperação prorrogado" : "Assinatura cancelada"
      setNotice(verb + " para " + pending.company.name + ".")
      setPending(null)
      setRevision(value => value + 1)
    } catch (reason) {
      if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN", "MFA_ENROLLMENT_REQUIRED"].includes(reason.code)) {
        onAccessRevoked()
        return
      }
      setActionError(reason instanceof Error ? reason.message : "Não foi possível confirmar.")
    } finally {
      setSaving(false)
    }
  }

  const pendingPlan = data?.plans.find(plan => plan.code === pending?.plan)

  return (
    <section className="space-y-6 pb-10" aria-labelledby="billing-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-[#278453]">Gestão comercial</p>
          <h1 id="billing-title" className="text-[25px] font-semibold tracking-[-.045em] md:text-[30px]">Planos e assinaturas</h1>
          <p className="max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
            Defina licenças, acompanhe testes e controle o acesso de cada empresa.
            Nenhuma cobrança é simulada ou registrada como paga.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!readOnly && <Button variant="outline" size="sm" onClick={()=>setManageOpen(true)}>
            Gerenciar planos
          </Button>}
          <Button variant="outline" size="sm" onClick={() => setRevision(n => n + 1)} disabled={loading}>
            <RefreshCw className={loading ? "size-4 animate-spin" : "size-4"} /> Atualizar
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {label:"Empresas cadastradas",value:data?.summary.totalCompanies,icon:CreditCard},
          {label:"Licenças com acesso",value:data?.summary.accessibleCompanies,icon:ShieldCheck},
          {label:"Testes gratuitos",value:data?.summary.trialing,icon:Clock3},
          {label:"Suspensas",value:data?.summary.suspended,icon:XCircle},
        ].map(item => (
          <Card key={item.label} className="gap-2 rounded-2xl border-border/70 bg-white py-4 shadow-none">
            <CardContent className="flex items-start justify-between gap-3 px-5">
              <div className="space-y-2">
                <p className="text-[11px] text-muted-foreground">{item.label}</p>
                {loading && !data ? <Skeleton className="h-8 w-16" /> :
                  <p className="text-[28px] font-semibold tracking-[-.055em] tabular-nums">{item.value ?? 0}</p>}
              </div>
              <span className="rounded-xl border border-[#e8f2eb] bg-[#f6fbf7] p-2.5 text-[#277d4b]">
                <item.icon className="size-4" />
              </span>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-[#e4ede6] bg-[#f8fcf9] px-4 py-3">
        <CircleAlert className="mt-0.5 size-4 shrink-0 text-[#2b7950]" />
        <p className="text-[12px] leading-relaxed text-[#355344]">
          <strong>Cobrança online ainda não configurada.</strong> O módulo administra testes e cortesia,
          mas não emite cobranças nem confirma pagamentos. As funcionalidades Food abaixo são um catálogo
          comercial planejado, ainda não entregues no sistema operacional.
        </p>
      </div>

      <div className="space-y-3">
        <div>
          <h2 className="text-[16px] font-semibold tracking-[-.025em]">Catálogo de planos</h2>
          <p className="text-[12px] text-muted-foreground">Preços mensais sugeridos, sujeitos à validação comercial.</p>
        </div>
        <div className="grid gap-3 lg:grid-cols-3">
          {(data?.plans ?? []).filter(plan=>!plan.archived).map(plan => (
            <Card key={plan.code} className={
              "relative gap-4 overflow-hidden rounded-2xl border py-5 shadow-none " +
              (plan.code === "pro" ? "border-[#9acba7] bg-gradient-to-br from-[#f4fbf6] via-white to-white" : "border-border/80 bg-white")
            }>
              <CardHeader className="space-y-2 px-5">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-[15px] font-semibold tracking-[-.025em]">{plan.name}</CardTitle>
                  {plan.code === "pro" && <Badge className="border-0 bg-[#e1f4e6] text-[#216b40] hover:bg-[#e1f4e6]">
                    <Sparkles className="mr-1 size-3" /> Destaque
                  </Badge>}
                </div>
                <p className="flex items-baseline gap-1">
                  <span className="text-[29px] font-semibold tracking-[-.05em] tabular-nums">{brl(plan.monthlyCents)}</span>
                  <span className="text-[11px] text-muted-foreground">/ mês</span>
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Anual à vista: {brl(plan.annualCents)} • equivalente a {brl(Math.round(plan.annualCents / 12))}/mês
                </p>
              </CardHeader>
              <CardContent className="space-y-3 px-5">
                <div className="h-px bg-border/60" />
                <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                  <span>{plan.maxUsers} usuários</span>
                  <span>•</span><span>{plan.maxTerminals} {plan.maxTerminals === 1 ? "terminal" : "terminais"}</span>
                </div>
                <div className="space-y-2.5">
                  {plan.features.map(feature => (
                    <div key={feature} className="flex items-start gap-2 text-[12px] leading-snug">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-[#288850]" />
                      <span>{feature}</span>
                    </div>
                  ))}
                </div>
                <p className="pt-1 text-[10px] font-medium text-amber-700">Recursos previstos para o Planora Food</p>
              </CardContent>
            </Card>
          ))}
          {loading && !data && [1,2,3].map(i => <Skeleton key={i} className="h-[310px] rounded-2xl" />)}
        </div>
      </div>

      <Card className="gap-0 rounded-2xl border-border/75 bg-white py-0 shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 p-5">
          <div className="space-y-1">
            <h2 className="text-[16px] font-semibold tracking-[-.03em]">Assinaturas por empresa</h2>
            <p className="text-[12px] text-muted-foreground">Ative testes, conceda cortesias ou suspenda licenças.</p>
          </div>
          <div className="relative w-full sm:w-[250px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Pesquisar empresas" placeholder="Buscar empresa..." value={search}
              onChange={event => setSearch(event.target.value)}
              className="h-9 rounded-lg pl-9 text-[12px]" />
          </div>
        </div>
        {error && <p role="alert" className="m-5 rounded-lg border border-red-200 bg-red-50 p-3 text-[12px] text-red-700">{error}</p>}
        {notice && <p role="status" className="mx-5 mt-4 rounded-lg border border-[#d0e9d7] bg-[#f5fbf6] p-3 text-[12px] text-[#237441]">{notice}</p>}
        <div className="divide-y divide-border/65">
          {(data?.companies ?? []).map(company => (
            <div key={company.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="truncate text-[13px] font-semibold">{company.name}</p>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <Badge variant="outline" className="font-normal">{labels[company.subscription.status]}</Badge>
                  <span>{company.subscription.planCode?.toUpperCase() ?? "Sem licença"}</span>
                  {company.subscription.endsAt && <span>• até {dateFormat.format(company.subscription.endsAt)}</span>}
                </div>
              </div>
              {!readOnly && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {company.subscription.status === "unassigned" && (
                    <Button size="sm" variant="outline" onClick={() => requestChange(company,data?.plans.find(plan=>!plan.archived)?.code ?? "core","trial")}>
                      Teste grátis <ArrowRight className="size-3.5" />
                    </Button>
                  )}
                  {company.subscription.status !== "canceled" && company.subscription.planCode && (
                    <Button size="sm" variant="ghost"
                      onClick={() => requestChange(company,company.subscription.planCode!,"cancel")}>
                      Cancelar
                    </Button>
                  )}
                  {company.subscription.endsAt !== null &&
                    company.subscription.graceUntil === null &&
                    company.subscription.source !== "gateway" &&
                    company.subscription.status !== "canceled" &&
                    Date.now() >= company.subscription.endsAt - 3 * 86400000 &&
                    Date.now() < company.subscription.endsAt + 7 * 86400000 && (
                    <Button size="sm" variant="outline"
                      onClick={() => requestChange(company,company.subscription.planCode!,"grace")}>
                      Prorrogar 7 dias
                    </Button>
                  )}
                  <Select key={company.id + revision} onValueChange={code=>requestChange(company,code,"courtesy")}>
                    <SelectTrigger aria-label={"Conceder plano à "+company.name}
                      className="w-[145px] rounded-lg text-[11px]">
                      <SelectValue placeholder="Conceder licença"/>
                    </SelectTrigger>
                    <SelectContent>
                      {(data?.plans ?? []).filter(plan=>!plan.archived).map(plan=>(
                        <SelectItem key={plan.code} value={plan.code}>{plan.name} · 30 dias</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          ))}
          {!loading && !error && data?.companies.length === 0 && (
            <p className="p-9 text-center text-[12px] text-muted-foreground">Nenhuma empresa encontrada.</p>
          )}
          {loading && !data && <div className="space-y-3 p-5">{[1,2,3].map(i=><Skeleton className="h-12 w-full" key={i}/>)}</div>}
        </div>
        {data && data.pages > 1 && (
          <div className="flex items-center justify-end gap-3 border-t border-border/70 px-5 py-3">
            <span className="text-[11px] text-muted-foreground">Página {data.page} de {data.pages}</span>
            <Button variant="outline" size="sm" disabled={data.page <= 1 || loading}
              onClick={() => setPage(p => Math.max(1,p-1))}>Anterior</Button>
            <Button variant="outline" size="sm" disabled={data.page >= data.pages || loading}
              onClick={() => setPage(p => p+1)}>Próxima</Button>
          </div>
        )}
      </Card>

      {!readOnly && <PlanManager open={manageOpen} onOpenChange={setManageOpen}
        plans={data?.plans ?? []} onChanged={()=>setRevision(n=>n+1)} />}
      <Dialog open={Boolean(pending)} onOpenChange={open => { if (!open && !saving) setPending(null) }}>
        <DialogContent className="sm:max-w-md">
          <div className="space-y-2 pr-8">
            <DialogTitle>Confirmar alteração de licença</DialogTitle>
            <DialogDescription>
              {pending?.company.name}. Esta ação será registrada na auditoria do Planora.
            </DialogDescription>
          </div>
          <div className="space-y-3 py-2 text-[13px]">
            <div className="rounded-xl border border-border/70 bg-muted/30 p-4">
              <p className="font-medium">{pendingPlan?.name ?? pending?.plan.toUpperCase()}</p>
              <p className="mt-1 text-[12px] text-muted-foreground">
                {pending?.action === "trial" ? "Liberar por 14 dias, uma única vez por empresa." :
                  pending?.action === "courtesy" ? "Liberar 30 dias gratuitamente. Não gera cobrança nem receita." :
                  pending?.action === "grace" ? "Prorrogar o acesso por 7 dias após o vencimento, uma única vez." :
                  "Interromper o acesso de licença imediatamente, preservando todos os dados."}
              </p>
            </div>
            {actionError && <p role="alert" className="text-[12px] text-red-700">{actionError}</p>}
          </div>
          <div className="flex flex-col-reverse justify-end gap-2 sm:flex-row">
            <Button variant="outline" disabled={saving} onClick={() => setPending(null)}>Voltar</Button>
            <Button disabled={saving || !pending} onClick={() => void confirmChange()}>
              {saving ? "Confirmando..." : "Confirmar alteração"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}
