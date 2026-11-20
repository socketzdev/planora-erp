import { useEffect, useRef, useState, type FormEvent } from "react"
import {
  ArrowRight, Building2, Check, CheckCircle2, Copy, House,
  Info, LoaderCircle, LockKeyhole, Mail, Phone, Scissors, ShieldCheck,
  ShoppingBag, Sparkles, UtensilsCrossed, XCircle,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import {
  adminClient, AuthApiError, billingClient,
  type BillingPlan, type Company,
} from "@/lib/auth-client"

type Phase = "editing" | "creating" | "success" | "error"
type Product = "food" | "services" | "commerce" | "real-estate"
type Payload = {
  name: string
  phone: string
  owner?: { ownerEmail: string; ownerPhone: string }
  planCode?: string
  key: string
}
type CreationResult = {
  company: Company
  replayed: boolean
  initialTrial?: { planCode: string; endsAt: number; status: "trialing" }
  ownerInvitation?: { token: string; email: string }
}
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "America/Sao_Paulo" })
const products = [
  { value: "food" as const, name: "Planora Food", summary: "Restaurantes, cafés e alimentação", Icon: UtensilsCrossed, available: true },
  { value: "services" as const, name: "Planora Serviços", summary: "Barbearias e agendamentos", Icon: Scissors, available: false },
  { value: "commerce" as const, name: "Planora Comércio", summary: "Lojas e vendas", Icon: ShoppingBag, available: false },
  { value: "real-estate" as const, name: "Planora Imóveis", summary: "Gestão imobiliária", Icon: House, available: false },
]

export function CreateCompanyDialog({
  open, onOpenChange, onCreated, onAccessRevoked, canAssignPlan,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (companyName: string) => void
  onAccessRevoked: () => void
  canAssignPlan: boolean
}) {
  const [phase, setPhase] = useState<Phase>("editing")
  const [product, setProduct] = useState<Product>("food")
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [ownerEmail, setOwnerEmail] = useState("")
  const [ownerPhone, setOwnerPhone] = useState("")
  const [plans, setPlans] = useState<BillingPlan[]>([])
  const [planCode, setPlanCode] = useState("")
  const [plansLoading, setPlansLoading] = useState(false)
  const [plansError, setPlansError] = useState("")
  const [error, setError] = useState("")
  const [created, setCreated] = useState<CreationResult | null>(null)
  const [inviteLink, setInviteLink] = useState("")
  const [copied, setCopied] = useState(false)
  const requestKey = useRef<string | null>(null)
  const pending = useRef<Payload | null>(null)
  const inFlight = useRef(false)
  const ownerRequested = Boolean(ownerEmail.trim() || ownerPhone.trim())
  const availablePlans = plans.filter(plan => !plan.archived)
  const selectedPlan = availablePlans.find(plan => plan.code === planCode)
  const eligible = name.trim().length >= 3 && product === "food" &&
    (!ownerRequested || (ownerEmail.trim() !== "" && ownerPhone.trim() !== "")) &&
    (!canAssignPlan || (!plansLoading && !plansError && Boolean(selectedPlan)))

  useEffect(() => {
    if (!open) return
    let alive = true
    setPlansLoading(true)
    setPlansError("")
    billingClient.listPlans()
      .then(result => {
        if (!alive) return
        setPlans(result.plans)
        const active = result.plans.filter(plan => !plan.archived)
        setPlanCode(previous => active.some(plan => plan.code === previous) ? previous :
          (active.find(plan => plan.code === "core") ?? active[0])?.code ?? "")
      })
      .catch(reason => {
        if (!alive) return
        if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN"].includes(reason.code)) {
          onAccessRevoked()
          return
        }
        setPlansError(reason instanceof Error ? reason.message : "Não foi possível carregar os planos disponíveis.")
      })
      .finally(() => { if (alive) setPlansLoading(false) })
    return () => { alive = false }
  }, [open, onAccessRevoked])

  function clearState() {
    setPhase("editing")
    setProduct("food")
    setName("")
    setPhone("")
    setOwnerEmail("")
    setOwnerPhone("")
    setPlanCode("")
    setPlansError("")
    setError("")
    setCreated(null)
    setInviteLink("")
    setCopied(false)
    requestKey.current = null
    pending.current = null
  }

  function changeOpen(next: boolean) {
    if (inFlight.current) return
    if (!next) clearState()
    onOpenChange(next)
  }

  function finish() {
    if (inFlight.current) return
    const completedName = created?.company.name
    setPhase("editing")
    setCreated(null)
    setInviteLink("")
    setCopied(false)
    setError("")
    pending.current = null
    requestKey.current = null
    onOpenChange(false)
    if (completedName) onCreated(completedName)
    setName("")
    setPhone("")
    setOwnerEmail("")
    setOwnerPhone("")
  }

  async function create(payload: Payload) {
    if (inFlight.current) return
    inFlight.current = true
    setError("")
    setPhase("creating")
    // The large form closes; a second, focused dialog is shown immediately.
    onOpenChange(false)
    try {
      const result = await adminClient.createCompany(
        payload.name, payload.phone, payload.key, payload.owner, payload.planCode
      )
      setCreated(result)
      setInviteLink(result.ownerInvitation
        ? window.location.origin + "/#invite=" + result.ownerInvitation.token : "")
      setCopied(false)
      requestKey.current = null
      setPhase("success")
    } catch (reason) {
      if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN"].includes(reason.code)) {
        setPhase("editing")
        onAccessRevoked()
      } else {
        setError(reason instanceof AuthApiError && reason.code === "IDEMPOTENCY_CONFLICT"
          ? "Esta tentativa já foi registrada com outros dados. Feche a janela e inicie um novo cadastro."
          : reason instanceof Error ? reason.message : "Falha ao criar a empresa.")
        setPhase("error")
      }
    } finally {
      inFlight.current = false
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!eligible || inFlight.current) return
    const key = requestKey.current ?? crypto.randomUUID()
    requestKey.current = key
    // Retry uses the exact old payload. Returning to the form can revise it,
    // but reuses the key to avoid duplicating an uncertain prior request.
    pending.current = {
      name: name.trim(), phone: phone.trim(), key,
      ...(ownerRequested ? {owner: {ownerEmail: ownerEmail.trim(), ownerPhone: ownerPhone.trim()}} : {}),
      ...(canAssignPlan && selectedPlan ? {planCode: selectedPlan.code} : {}),
    }
    void create(pending.current)
  }

  function backToForm() {
    if (inFlight.current) return
    // Keep the same idempotency key after uncertain network failures.
    // Editing input will receive a conflict if the first request was committed.
    setPhase("editing")
    onOpenChange(true)
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteLink)
      setCopied(true)
      setError("")
    } catch {
      setError("Não foi possível copiar automaticamente. Selecione o link no campo para copiar.")
    }
  }

  return (
    <>
      <Dialog open={open && phase === "editing"} onOpenChange={changeOpen}>
        <DialogContent
          data-company-create-wizard
          className="flex h-[min(94dvh,840px)] w-[calc(100vw-1rem)] max-w-[1120px] flex-col gap-0 overflow-hidden rounded-2xl border-border/80 bg-background p-0 shadow-2xl sm:w-[calc(100vw-2rem)] sm:rounded-[24px]">
          <div className="shrink-0 border-b border-border/70 px-4 py-4 pr-12 sm:px-7 sm:py-6 sm:pr-14">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary">
                  <Building2 className="size-5" aria-hidden="true"/>
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <DialogTitle className="text-[22px] font-semibold tracking-tight sm:text-[26px]">Criar empresa</DialogTitle>
                    <Badge variant="outline">Nova organização</Badge>
                  </div>
                  <DialogDescription className="mt-1 max-w-xl text-[12px] leading-relaxed sm:text-[13px]">
                    Configure o produto, o plano e o acesso inicial em um único cadastro.
                  </DialogDescription>
                </div>
              </div>
              <div className="hidden items-center gap-2 text-[11px] text-muted-foreground lg:flex">
                <ShieldCheck className="size-4 text-primary"/>
                Cadastro seguro e provisionamento automático
              </div>
            </div>
          </div>

          <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" aria-label="Formulário de criação de empresa">
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-7 sm:py-6">
              <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(280px,1fr)] lg:gap-6">
                <div className="flex min-w-0 flex-col gap-5">
                  <Card className="gap-0 border-border/70 bg-white py-0 shadow-none">
                    <CardHeader className="gap-1 px-4 pb-4 pt-4 sm:px-5 sm:pt-5">
                      <div className="flex items-center gap-2"><Badge variant="secondary">01</Badge><CardTitle className="text-sm">Tipo de negócio</CardTitle></div>
                      <CardDescription className="text-xs">Selecione o produto da plataforma para esta empresa.</CardDescription>
                    </CardHeader>
                    <CardContent className="px-4 pb-4 sm:px-5 sm:pb-5">
                      <RadioGroup value={product} onValueChange={value => setProduct(value as Product)}
                        aria-label="Tipo de empresa" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {products.map(({value, name: productName, summary, Icon, available}) => (
                          <label key={value} htmlFor={"company-product-"+value}
                            className={"relative flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors " +
                              (product === value ? "border-primary/60 bg-primary/[0.045]" : "border-border/80 bg-white") +
                              (!available ? " cursor-not-allowed opacity-55" : " hover:border-primary/30")}>
                            <RadioGroupItem id={"company-product-"+value} value={value} disabled={!available}
                              aria-label={productName} className="mt-0.5"/>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-2 text-[13px] font-semibold">
                                <Icon className="size-4 text-primary" aria-hidden="true"/>
                                {productName}
                              </span>
                              <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground">{summary}</span>
                              {!available && <Badge variant="outline" className="mt-2 text-[10px]">Em breve</Badge>}
                            </span>
                          </label>
                        ))}
                      </RadioGroup>
                    </CardContent>
                  </Card>

                  <Card className="gap-0 border-border/70 bg-white py-0 shadow-none">
                    <CardHeader className="gap-1 px-4 pb-4 pt-4 sm:px-5 sm:pt-5">
                      <div className="flex items-center gap-2"><Badge variant="secondary">02</Badge><CardTitle className="text-sm">Dados da empresa</CardTitle></div>
                      <CardDescription className="text-xs">Informações essenciais para criar o cadastro.</CardDescription>
                    </CardHeader>
                    <CardContent className="px-4 pb-5 sm:px-5">
                      <FieldGroup className="gap-4">
                        <Field>
                          <FieldLabel htmlFor="company-name">Nome da empresa <span className="text-destructive">*</span></FieldLabel>
                          <Input id="company-name" required autoFocus minLength={3} maxLength={100}
                            placeholder="Ex.: Bella Pizza" value={name} onChange={event => setName(event.target.value)}
                            className="h-10" autoComplete="organization"/>
                          <FieldDescription className="text-[11px]">Nome exibido no diretório administrativo.</FieldDescription>
                        </Field>
                        <Field>
                          <FieldLabel htmlFor="company-phone">Telefone <span className="font-normal text-muted-foreground">(opcional)</span></FieldLabel>
                          <Input id="company-phone" type="tel" autoComplete="tel" maxLength={25}
                            placeholder="(17) 99999-9999" inputMode="tel" value={phone}
                            onChange={event => setPhone(event.target.value)} className="h-10"/>
                        </Field>
                      </FieldGroup>
                    </CardContent>
                  </Card>

                  <Card className="gap-0 border-border/70 bg-white py-0 shadow-none">
                    <CardHeader className="gap-1 px-4 pb-4 pt-4 sm:px-5 sm:pt-5">
                      <div className="flex items-center gap-2"><Badge variant="secondary">03</Badge><CardTitle className="text-sm">Proprietário inicial</CardTitle><Badge variant="outline">Opcional</Badge></div>
                      <CardDescription className="text-xs">
                        Um convite de acesso único pode ser preparado junto com a empresa.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="px-4 pb-5 sm:px-5">
                      <FieldGroup className="gap-4">
                        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                          <Field>
                            <FieldLabel htmlFor="company-owner-email"><Mail className="size-3.5"/> E-mail</FieldLabel>
                            <Input id="company-owner-email" type="email" aria-label="E-mail do primeiro proprietário"
                              autoComplete="email" maxLength={254} required={Boolean(ownerPhone.trim())}
                              placeholder="responsavel@empresa.com" value={ownerEmail}
                              onChange={event => setOwnerEmail(event.target.value)} className="h-10"/>
                          </Field>
                          <Field>
                            <FieldLabel htmlFor="company-owner-phone"><Phone className="size-3.5"/> WhatsApp</FieldLabel>
                            <Input id="company-owner-phone" type="tel" aria-label="WhatsApp do primeiro proprietário"
                              autoComplete="tel" maxLength={40} pattern="[+][1-9][0-9]{9,14}"
                              title="Formato internacional, ex.: +5516999999999"
                              required={Boolean(ownerEmail.trim())} placeholder="+5516999999999"
                              value={ownerPhone} onChange={event => setOwnerPhone(event.target.value)} className="h-10"/>
                          </Field>
                        </div>
                        <FieldDescription className="flex items-start gap-2 text-[11px] leading-relaxed">
                          <LockKeyhole className="mt-0.5 size-3.5 shrink-0"/>
                          Ao informar um responsável, preencha ambos os campos. O convite será entregue por você;
                          o cadastro exige verificação independente do WhatsApp.
                        </FieldDescription>
                      </FieldGroup>
                    </CardContent>
                  </Card>
                </div>

                <div className="flex min-w-0 flex-col gap-5 lg:sticky lg:top-0">
                  <Card className="gap-0 border-border/70 bg-white py-0 shadow-none">
                    <CardHeader className="gap-1 px-4 pb-4 pt-4 sm:px-5 sm:pt-5">
                      <div className="flex items-center gap-2"><Badge variant="secondary">04</Badge><CardTitle className="text-sm">Plano de acesso</CardTitle></div>
                      <CardDescription className="text-xs">
                        Escolha um plano existente no catálogo, sem digitar códigos.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-3 px-4 pb-5 sm:px-5">
                      {plansLoading ? <Skeleton className="h-10 w-full"/> : (
                        <Field>
                          <FieldLabel htmlFor="company-plan">Plano da empresa</FieldLabel>
                          <Select value={canAssignPlan ? planCode : ""} onValueChange={setPlanCode}
                            disabled={!canAssignPlan || availablePlans.length === 0}>
                            <SelectTrigger id="company-plan" aria-label="Plano da empresa" className="h-10 w-full text-[13px]">
                              <SelectValue placeholder={canAssignPlan ? "Selecione um plano" : "Sem plano"}/>
                            </SelectTrigger>
                            <SelectContent>
                              {availablePlans.map(plan => (
                                <SelectItem key={plan.code} value={plan.code}>
                                  {plan.name} · {money.format(plan.monthlyCents / 100)}/mês
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                      )}
                      {plansError && <div role="alert" className="flex flex-col gap-2 rounded-lg border border-destructive/20 p-3">
                        <p className="text-[11px] text-destructive">{plansError}</p>
                        <Button type="button" variant="outline" size="sm" onClick={() => {
                          setPlansLoading(true); setPlansError("")
                          billingClient.listPlans().then(result => {
                            setPlans(result.plans)
                            const active = result.plans.filter(p => !p.archived)
                            setPlanCode(active.find(p => p.code === "core")?.code ?? active[0]?.code ?? "")
                          }).catch(reason => setPlansError(reason instanceof Error ? reason.message : "Erro ao carregar planos."))
                            .finally(() => setPlansLoading(false))
                        }}>Tentar novamente</Button>
                      </div>}
                      {canAssignPlan && !plansLoading && !plansError && availablePlans.length === 0 &&
                        <p role="alert" className="text-[11px] text-destructive">Não há planos ativos. Cadastre um plano no Financeiro para continuar.</p>}
                      {!canAssignPlan ? (
                        <p className="flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
                          <Info className="mt-0.5 size-3.5 shrink-0"/>
                          Somente o proprietário da plataforma pode ativar um plano. O cadastro será criado sem licença.
                        </p>
                      ) : selectedPlan ? (
                        <div className="flex flex-col gap-2 rounded-xl bg-muted/40 p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-semibold">{selectedPlan.name}</span>
                            <Badge variant="outline">Versão {selectedPlan.version}</Badge>
                          </div>
                          <span className="text-[23px] font-semibold tabular-nums tracking-tight">
                            {money.format(selectedPlan.monthlyCents / 100)}
                            <span className="ml-1 text-[11px] font-normal text-muted-foreground">/mês (referência)</span>
                          </span>
                          <Separator/>
                          <p className="text-[11px] leading-relaxed text-muted-foreground">
                            Avaliação de 14 dias, sem cobrança ou renovação automática.
                            O plano não significa que o módulo Food já esteja em operação.
                          </p>
                        </div>
                      ) : null}
                    </CardContent>
                  </Card>

                  <Card className="gap-0 border-primary/15 bg-white py-0 shadow-none">
                    <CardHeader className="gap-1 px-4 pb-3 pt-4 sm:px-5 sm:pt-5">
                      <div className="flex items-center gap-2"><Sparkles className="size-4 text-primary"/><CardTitle className="text-sm">Resumo do cadastro</CardTitle></div>
                      <CardDescription className="text-xs">Confira antes de criar.</CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-3 px-4 pb-5 text-[12px] sm:px-5">
                      <div className="flex justify-between gap-3"><span className="text-muted-foreground">Empresa</span><strong className="min-w-0 truncate text-right">{name.trim() || "A definir"}</strong></div>
                      <Separator/>
                      <div className="flex justify-between gap-3"><span className="text-muted-foreground">Produto</span><span className="font-medium">Planora Food</span></div>
                      <Separator/>
                      <div className="flex justify-between gap-3"><span className="text-muted-foreground">Plano</span><span className="font-medium">{canAssignPlan ? (selectedPlan?.name ?? "A selecionar") : "Sem licença"}</span></div>
                      <Separator/>
                      <div className="flex justify-between gap-3"><span className="text-muted-foreground">Proprietário</span><span className="font-medium">{ownerRequested ? "Convite preparado" : "Adicionar depois"}</span></div>
                      <div className="flex items-start gap-2 rounded-lg border border-border/70 bg-muted/25 p-3 text-[11px] leading-relaxed text-muted-foreground">
                        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary"/>
                        Ambiente técnico isolado provisionado automaticamente. Mesas, pedidos e operações começam vazios.
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-col gap-3 border-t border-border/70 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-7 sm:py-4">
              <p className="hidden max-w-[400px] text-[11px] leading-relaxed text-muted-foreground sm:block">
                <CheckCircle2 className="mr-1 inline size-3.5 align-text-bottom text-primary"/>
                Dados e plano são confirmados pelo servidor. Nenhum pagamento será efetuado.
              </p>
              <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row">
                <Button type="button" variant="outline" className="h-10 sm:min-w-28"
                  onClick={() => changeOpen(false)}>Cancelar</Button>
                <Button type="submit" disabled={!eligible} className="h-10 gap-2 sm:min-w-40">
                  Criar empresa <ArrowRight className="size-4" aria-hidden="true"/>
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={phase !== "editing"} onOpenChange={next => {
        if (next || inFlight.current) return
        if (phase === "success") finish()
        else if (phase === "error") {clearState(); onOpenChange(false)}
      }}>
        <DialogContent data-company-create-progress
          className="flex w-[calc(100%-2rem)] max-w-[490px] flex-col items-center gap-4 rounded-[24px] border-border/80 bg-white px-5 pb-6 pt-9 text-center shadow-2xl sm:px-8 sm:pb-8">
          {phase === "creating" ? <>
            <div className="flex size-18 items-center justify-center rounded-[24px] border border-primary/15 bg-primary/5 text-primary">
              <LoaderCircle className="size-9 animate-spin" aria-hidden="true"/>
            </div>
            <DialogTitle className="text-[23px] font-semibold tracking-tight">Criando sua empresa</DialogTitle>
            <DialogDescription className="max-w-sm text-[13px] leading-relaxed">
              Registrando os dados, preparando o ambiente isolado e configurando o acesso selecionado.
            </DialogDescription>
            <div className="w-full rounded-xl border border-border/80 bg-muted/20 px-4 py-3 text-left text-[12px] text-muted-foreground" role="status" aria-live="polite">
              <LoaderCircle className="mr-2 inline size-3.5 animate-spin text-primary"/>
              Aguardando confirmação do servidor...
            </div>
            <p className="text-[11px] text-muted-foreground">Não feche esta janela durante a operação.</p>
          </> : phase === "success" && created ? <>
            <div className="flex size-20 items-center justify-center rounded-full bg-primary/10 text-primary motion-safe:animate-in motion-safe:zoom-in-50 motion-safe:fade-in motion-safe:duration-500">
              <svg viewBox="0 0 56 56" className="size-12" fill="none" aria-hidden="true">
                <path d="M12 28 L23 39 L44 17" stroke="currentColor" strokeWidth="4.5"
                  strokeLinecap="round" strokeLinejoin="round" strokeDasharray="64"
                  className="motion-safe:animate-[planora-company-check-draw_700ms_250ms_ease-out_both]"/>
              </svg>
            </div>
            <DialogTitle className="text-[24px] font-semibold tracking-tight">Concluído!</DialogTitle>
            <DialogDescription className="max-w-sm text-[13px] leading-relaxed">
              <strong className="text-foreground">{created.company.name}</strong> foi cadastrada e seu ambiente técnico está preparado.
            </DialogDescription>
            <div className="flex w-full flex-col gap-3 rounded-xl border border-border/80 bg-muted/25 p-4 text-left text-[12px]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Produto</span><span className="font-medium">Planora Food</span>
              </div>
              <Separator/>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Plano</span>
                <span className="font-medium">{created.initialTrial
                  ? (plans.find(p => p.code === created.initialTrial?.planCode)?.name ?? created.initialTrial.planCode)
                  : created.replayed ? "Cadastro recuperado" : "Sem licença inicial"}</span>
              </div>
              {created.initialTrial && <>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Avaliação até</span>
                  <span className="font-medium">{date.format(new Date(created.initialTrial.endsAt))}</span>
                </div>
                <p className="text-[11px] text-muted-foreground">Teste técnico, sem cobrança automática.</p>
              </>}
            </div>
            {created.replayed && <p className="text-[11px] leading-relaxed text-muted-foreground">
              A tentativa anterior já tinha criado esta empresa. Nenhum cadastro duplicado foi realizado.
            </p>}
            {inviteLink ? <div className="flex w-full flex-col gap-2 rounded-xl border border-primary/20 bg-primary/[0.025] p-4 text-left">
              <p className="text-[12px] font-semibold">Convite do primeiro proprietário</p>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Copie e envie ao responsável. Este link contém um token de uso único e não poderá ser recuperado depois.
              </p>
              <Input aria-label="Link de acesso do proprietário" readOnly value={inviteLink}
                onFocus={event => event.target.select()} className="h-9 text-[11px]"/>
              <Button type="button" variant="outline" className="w-full" onClick={() => void copyInvite()}>
                {copied ? <Check className="size-4"/> : <Copy className="size-4"/>}
                {copied ? "Link copiado" : "Copiar convite"}
              </Button>
            </div> : created.replayed && ownerRequested && <p className="text-[12px] leading-relaxed text-muted-foreground">
              O convite da tentativa anterior não pode ser exibido novamente. Em Empresas, acesse a equipe,
              revogue o convite pendente e emita outro com segurança.
            </p>}
            <Progress value={100} aria-label="Cadastro concluído" className="w-full"/>
            {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
            <Button type="button" className="h-10 w-full" onClick={finish}>
              <CheckCircle2 className="size-4"/> Concluir
            </Button>
          </> : phase === "error" ? <>
            <div className="flex size-18 items-center justify-center rounded-[24px] bg-destructive/10 text-destructive">
              <XCircle className="size-9" aria-hidden="true"/>
            </div>
            <DialogTitle className="text-[22px] font-semibold tracking-tight">Não foi possível criar a empresa</DialogTitle>
            <DialogDescription className="max-w-sm text-[12px] leading-relaxed">
              A operação não foi confirmada. Você pode tentar novamente com a mesma chave de segurança,
              sem arriscar um cadastro duplicado.
            </DialogDescription>
            <p role="alert" className="w-full rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-left text-[12px] text-destructive">{error}</p>
            <div className="flex w-full flex-col gap-2 sm:flex-row">
              <Button type="button" variant="outline" className="h-10 flex-1" onClick={backToForm}>Voltar e revisar</Button>
              <Button type="button" className="h-10 flex-1" disabled={!pending.current}
                onClick={() => {if (pending.current) void create(pending.current)}}>
                <LoaderCircle className="size-4" aria-hidden="true"/> Tentar novamente
              </Button>
            </div>
          </> : null}
        </DialogContent>
      </Dialog>
    </>
  )
}
