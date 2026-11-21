import { useEffect, useRef, useState, type FormEvent } from "react"
import {
  ArrowLeft, ArrowRight, Building2, Check, CheckCircle2, ChevronDown, ChevronRight, Copy, House,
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

// Foto editorial licenciada do Unsplash, usada diretamente do CDN (sem imagens
// ou fontes proprietárias incorporadas no repositório). A seleção é Food até
// que outros produtos estejam realmente implementados.
const foodPhoto = "https://images.unsplash.com/photo-1713195959066-8698d2aa817e?auto=format&fit=crop&w=1200&q=85"

function ProductArtwork({ compact = false }: { compact?: boolean }) {
  const [failed, setFailed] = useState(false)

  if (failed) return (
    <div data-company-image-fallback role="img" aria-label="Imagem de restaurante indisponível"
      className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#d9e9dc] via-[#eff6ef] to-[#cadfce] text-[#2e6446]">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-white/75 shadow-sm">
        <UtensilsCrossed className="size-7" aria-hidden="true"/>
      </span>
      <span className="max-w-[240px] px-4 text-center text-[12px] font-medium">
        Um novo espaço para o seu negócio.
      </span>
    </div>
  )

  return (
    <img src={foodPhoto} alt="Fotografia de um restaurante moderno com mesas e luz natural"
      loading={compact ? "lazy" : "eager"} decoding="async"
      referrerPolicy="no-referrer" draggable={false}
      onError={() => setFailed(true)}
      className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
    />
  )
}

const steps = ["Produto", "Empresa", "Responsável", "Plano", "Revisão"] as const
const phonePattern = /^\+?[\d()\s-]{8,25}$/
const whatsappPattern = /^\+[1-9][0-9]{9,14}$/
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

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
  const [step, setStep] = useState(1)
  const [validationError, setValidationError] = useState("")
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const stepTitleRef = useRef<HTMLHeadingElement | null>(null)
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [ownerEmail, setOwnerEmail] = useState("")
  const [ownerPhone, setOwnerPhone] = useState("")
  const [plans, setPlans] = useState<BillingPlan[]>([])
  const [planCode, setPlanCode] = useState("")
  const [plansLoading, setPlansLoading] = useState(false)
  const [plansError, setPlansError] = useState("")
  const [error, setError] = useState("")
  const [apiErrorCode, setApiErrorCode] = useState<string | null>(null)
  const [created, setCreated] = useState<CreationResult | null>(null)
  const [inviteLink, setInviteLink] = useState("")
  const [copied, setCopied] = useState(false)
  const requestKey = useRef<string | null>(null)
  const pending = useRef<Payload | null>(null)
  const inFlight = useRef(false)
  const ownerRequested = Boolean(ownerEmail.trim() || ownerPhone.trim())
  const availablePlans = plans.filter(plan => !plan.archived)
  const selectedPlan = availablePlans.find(plan => plan.code === planCode)
  const normalizedName = name.trim().replace(/\s+/g, " ")
  const nameValid = normalizedName.length >= 3 && normalizedName.length <= 100 &&
    !/[\x00-\x1f\x7f]/.test(normalizedName)
  const companyPhoneDigits = phone.replace(/\D/g, "").length
  const companyPhoneValid = !phone.trim() ||
    (phone.trim().length <= 25 && phonePattern.test(phone.trim()) &&
      companyPhoneDigits >= 8 && companyPhoneDigits <= 15)
  const ownerValid = !ownerRequested ||
    (emailPattern.test(ownerEmail.trim()) && whatsappPattern.test(ownerPhone.trim()))
  const planValid = !canAssignPlan || (!plansLoading && !plansError && Boolean(selectedPlan))
  const eligible = nameValid && companyPhoneValid && ownerValid && planValid && product === "food"

  function validForStep(index: number) {
    if (index === 1) return product === "food"
    if (index === 2) return nameValid && companyPhoneValid
    if (index === 3) return ownerValid
    if (index === 4) return planValid
    return eligible
  }

  function validationMessage(index: number) {
    if (index === 2) return !nameValid
      ? "Informe um nome entre 3 e 100 caracteres."
      : "Informe um telefone com 8 a 15 dígitos ou deixe o campo vazio."
    if (index === 3) return "Para convidar o proprietário, informe e-mail e WhatsApp no formato internacional (+55...). Ou deixe ambos vazios."
    if (index === 4) return plansError || "Selecione um plano disponível para continuar."
    return "Revise os dados antes de continuar."
  }

  function nextStep() {
    if (!validForStep(step)) {
      setValidationError(validationMessage(step))
      const invalidField = step === 2 ? (!nameValid ? "company-name" : "company-phone")
        : step === 3 ? (!emailPattern.test(ownerEmail.trim()) ? "company-owner-email" : "company-owner-phone")
          : step === 4 ? "company-plan" : null
      if (invalidField) document.getElementById(invalidField)?.focus()
      return
    }
    setValidationError("")
    setStep(current => Math.min(5, current + 1))
  }

  function previousStep() {
    setValidationError("")
    setStep(current => Math.max(1, current - 1))
  }

  useEffect(() => {
    if (!open || phase !== "editing") return
    if (scrollRef.current) scrollRef.current.scrollTop = 0
    if (step === 2) document.getElementById("company-name")?.focus()
    else if (step === 3) document.getElementById("company-owner-email")?.focus()
    else if (step > 1) stepTitleRef.current?.focus()
  }, [step, open, phase])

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
    setStep(1)
    setValidationError("")
    setName("")
    setPhone("")
    setOwnerEmail("")
    setOwnerPhone("")
    setPlanCode("")
    setPlansError("")
    setError("")
    setApiErrorCode(null)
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
    setStep(1)
    setValidationError("")
    setCreated(null)
    setInviteLink("")
    setCopied(false)
    setError("")
    setApiErrorCode(null)
    pending.current = null
    requestKey.current = null
    onOpenChange(false)
    if (completedName) onCreated(completedName)
    setName("")
    setPhone("")
    setOwnerEmail("")
    setOwnerPhone("")
    setProduct("food")
    setPlanCode("")
  }

  async function create(payload: Payload) {
    if (inFlight.current) return
    inFlight.current = true
    setError("")
    setApiErrorCode(null)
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
        const code = reason instanceof AuthApiError ? reason.code : null
        setApiErrorCode(code)
        const actionable: Record<string, string> = {
          INVALID_PLAN: "Este plano não está mais disponível. Volte à etapa de plano e escolha outra opção.",
          INVALID_COMPANY_NAME: "O nome foi recusado. Volte à etapa Empresa para corrigir.",
          INVALID_PHONE: "O telefone foi recusado. Volte à etapa Empresa para corrigir.",
          INVALID_COMPANY_OWNER: "O convite está inválido. Revise o e-mail e o WhatsApp do responsável.",
          MFA_ENROLLMENT_REQUIRED: "Para atribuir o plano em produção, ative o autenticador na área Segurança e tente novamente.",
          IDEMPOTENCY_CONFLICT: "Esta chave já foi usada com dados diferentes. Feche e confira na lista de empresas antes de iniciar outro cadastro.",
        }
        setError((code && actionable[code]) ||
          (reason instanceof Error ? reason.message : "Falha ao criar a empresa."))
        setPhase("error")
      }
    } finally {
      inFlight.current = false
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current) return
    if (step < 5) { nextStep(); return }
    if (!eligible) { setValidationError(validationMessage(5)); return }
    const key = requestKey.current ?? crypto.randomUUID()
    requestKey.current = key
    // Retry uses the exact old payload. Returning to the form can revise it,
    // but reuses the key to avoid duplicating an uncertain prior request.
    pending.current = {
      name: normalizedName, phone: phone.trim(), key,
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
    if (apiErrorCode === "INVALID_PLAN") setStep(4)
    else if (["INVALID_COMPANY_NAME", "INVALID_PHONE"].includes(apiErrorCode ?? "")) setStep(2)
    else if (apiErrorCode === "INVALID_COMPANY_OWNER") setStep(3)
    setValidationError("")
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
        <DialogContent data-company-create-wizard
          className="flex h-[min(94dvh,840px)] w-[calc(100vw-1rem)] max-w-[1180px] flex-col gap-0 overflow-hidden rounded-2xl border-border/80 bg-white p-0 shadow-2xl sm:w-[calc(100vw-2rem)] sm:rounded-[26px]">
          <div className="flex min-h-0 flex-1">
            <aside className="relative hidden w-[40%] shrink-0 flex-col overflow-hidden border-r border-[#e9efe9] bg-[#f5faf5] lg:flex"
              data-company-product-hero aria-label="Apresentação visual do Planora Food">
              <div className="relative z-10 space-y-3 px-8 pt-10">
                <Badge variant="outline"
                  className="w-fit border-[#d9e8de] bg-white px-3 py-1 text-[11px] text-[#236b43]">
                  <UtensilsCrossed className="size-3.5" aria-hidden="true"/> Planora Food
                </Badge>
                <h2 className="max-w-[350px] text-[28px] font-semibold leading-[1.15] tracking-[-.045em] text-[#21422e]">
                  Tudo começa com uma boa estrutura.
                </h2>
                <p className="max-w-[335px] text-[13px] leading-relaxed text-[#6d8273]">
                  O essencial para preparar sua empresa com organização e segurança.
                </p>
              </div>
              <div className="relative mx-7 mb-7 mt-7 min-h-[250px] flex-1 overflow-hidden rounded-[23px] bg-[#dce9df] shadow-[0_10px_30px_rgba(32,65,43,.09)]">
                <ProductArtwork/>
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-start gap-2.5 bg-gradient-to-t from-black/75 via-black/45 to-transparent px-5 pb-5 pt-14 text-white">
                  <ShieldCheck className="mt-0.5 size-[19px] shrink-0" aria-hidden="true"/>
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold">Provisionamento automático</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-white/85">
                      Ambiente técnico isolado e vazio
                    </p>
                  </div>
                </div>
              </div>
            </aside>

            <form onSubmit={submit} aria-label="Formulário de criação de empresa" noValidate
              className="flex min-h-0 min-w-0 flex-1 flex-col bg-white">
              <div className="shrink-0 border-b border-border/70 px-4 pb-4 pt-5 pr-12 sm:px-7 sm:pb-5 sm:pt-7 sm:pr-14">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <Building2 className="size-3.5 text-primary" aria-hidden="true"/>
                  <span>Nova organização</span>
                  <ChevronRight className="size-3" aria-hidden="true"/>
                  <span className="font-medium text-primary">Etapa {step} de 5</span>
                </div>
                <DialogTitle className="mt-2 text-[22px] font-semibold tracking-tight text-foreground sm:text-[26px]">
                  Criar empresa
                </DialogTitle>
                <DialogDescription className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                  Configure seu negócio em cinco etapas simples e seguras.
                </DialogDescription>
                <Progress value={(step / 5) * 100} aria-label={"Progresso da criação: etapa " + step + " de 5"}
                  className="mt-4 h-1.5"/>
                <nav aria-label="Etapas da criação de empresa" className="mt-3">
                  <ol className="grid grid-cols-5 gap-1.5">
                    {steps.map((label, index) => {
                      const number = index + 1
                      return <li key={label} className="min-w-0">
                        <button type="button" disabled={number > step}
                          aria-current={number === step ? "step" : undefined}
                          aria-label={"Ir para etapa " + number + ": " + label}
                          onClick={() => {
                            if (number >= step) return
                            setStep(number)
                            setValidationError("")
                          }}
                          className={"flex w-full items-center justify-center gap-1.5 rounded-md px-1 py-1.5 text-[10px] font-medium transition-colors sm:text-[11px] " +
                            (number === step ? "bg-primary/10 text-primary" :
                              number < step ? "text-foreground hover:bg-muted/70" : "cursor-default text-muted-foreground/60")}>
                          <span className={"flex size-4 shrink-0 items-center justify-center rounded-full border text-[9px] " +
                            (number <= step ? "border-primary/50 text-primary" : "border-border text-muted-foreground")}>
                            {number < step ? <CheckCircle2 className="size-3" aria-hidden="true"/> : number}
                          </span>
                          <span className="hidden truncate min-[400px]:inline">{label}</span>
                        </button>
                      </li>
                    })}
                  </ol>
                </nav>
              </div>

              <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-7 sm:py-7"
                data-company-step-content>
                <section key={step} className="flex min-h-0 flex-col gap-5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-2 motion-safe:duration-200"
                  aria-labelledby="company-step-title">
                  <div className="flex flex-col gap-1.5">
                    {step > 1 && (
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
                          {steps[step - 1]}
                        </span>
                      </div>
                    )}
                    <h3 id="company-step-title" tabIndex={-1} ref={stepTitleRef}
                      className="text-[19px] font-semibold tracking-tight outline-none">
                      {step === 1 ? "Qual é o tipo de empresa?" :
                        step === 2 ? "Vamos conhecer sua empresa." :
                        step === 3 ? "Quem vai administrar o negócio?" :
                        step === 4 ? "Escolha o plano ideal." : "Tudo pronto para criar?"}
                    </h3>
                    <p className="text-[12px] leading-relaxed text-muted-foreground">
                      {step === 1 ? "Escolha o produto disponível para o seu cadastro." :
                        step === 2 ? "Cadastre o nome que aparecerá no painel administrativo." :
                        step === 3 ? "Você pode convidar o primeiro proprietário agora ou deixar para depois." :
                        step === 4 ? "Planos são carregados do catálogo real do Planora, sem digitação manual." :
                        "Confira as informações. O servidor validará o cadastro e preparará o ambiente automaticamente."}
                    </p>
                  </div>

                  {step === 1 && <>
                    <div className="relative h-32 overflow-hidden rounded-2xl bg-[#e0ece1] lg:hidden"
                      data-company-mobile-illustration>
                      <ProductArtwork compact/>
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-4 pb-3 pt-7 text-[12px] font-semibold text-white">
                        Planora Food
                      </div>
                    </div>

                    <RadioGroup value={product} onValueChange={value => {
                      setProduct(value as Product)
                      setValidationError("")
                    }} aria-label="Tipo de empresa" className="flex flex-col gap-3">
                      <div data-company-selected-product="true"
                        className="overflow-hidden rounded-[18px] border border-[#9ecfb0] bg-[#f5fbf7] shadow-[0_2px_10px_rgba(21,109,59,.035)]">
                        <div className="flex min-w-0 items-center gap-3 p-4">
                          <span className="flex size-11 shrink-0 items-center justify-center rounded-[13px] bg-[#e1f3e6] text-[#167947]">
                            <UtensilsCrossed className="size-5" aria-hidden="true"/>
                          </span>
                          <label htmlFor="company-product-food" className="min-w-0 flex-1 cursor-pointer">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="text-[14px] font-semibold text-[#203c2a]">Planora Food</span>
                              <span className="rounded-full bg-[#e0f2e6] px-2 py-0.5 text-[10px] font-medium text-[#237c4d]">
                                Disponível
                              </span>
                            </span>
                            <span className="mt-1 block text-[12px] leading-relaxed text-[#6a7f70]">
                              Restaurantes, cafés e alimentação
                            </span>
                          </label>
                          <RadioGroupItem id="company-product-food" value="food"
                            aria-label="Planora Food" className="shrink-0 border-[#2f9b64]"/>
                        </div>
                      </div>

                      <details data-company-future-products="true"
                        className="group min-w-0 overflow-hidden rounded-[15px] border border-[#e7ebe7] bg-white">
                        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-left marker:hidden focus-visible:outline-2 focus-visible:outline-[#16814e] [&::-webkit-details-marker]:hidden">
                          <span className="min-w-0">
                            <span className="block text-[12px] font-semibold text-[#4e6154]">Outros segmentos</span>
                            <span className="mt-0.5 block text-[11px] text-[#87948a]">Serviços, comércio e imóveis · em breve</span>
                          </span>
                          <ChevronDown className="size-4 shrink-0 text-[#8b9890] transition-transform duration-200 group-open:rotate-180" aria-hidden="true"/>
                        </summary>
                        <div className="divide-y divide-[#edf0ed] border-t border-[#edf0ed] px-4">
                          {products.filter(item => !item.available).map(({value, name: productName, summary, Icon}) => (
                            <div key={value} className="flex min-w-0 items-center gap-3 py-3.5">
                              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#f3f5f3] text-[#798b80]">
                                <Icon className="size-[18px]" aria-hidden="true"/>
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-[12px] font-medium text-[#516156]">{productName}</p>
                                <p className="mt-0.5 text-[11px] text-[#94a096]">{summary}</p>
                              </div>
                              <Badge variant="outline" className="shrink-0 border-[#e7eae7] bg-[#fafbfa] text-[10px] font-normal text-[#87948a]">
                                Em breve
                              </Badge>
                            </div>
                          ))}
                        </div>
                      </details>
                    </RadioGroup>
                  </>}

                  {step === 2 && <FieldGroup className="gap-5">
                    <Field>
                      <FieldLabel htmlFor="company-name">Nome da empresa <span className="text-destructive">*</span></FieldLabel>
                      <Input id="company-name" autoFocus autoComplete="organization" maxLength={100}
                        placeholder="Ex.: Bella Pizza" value={name}
                        aria-invalid={Boolean(validationError) && !nameValid}
                        onChange={event => {setName(event.target.value);setValidationError("")}}
                        className="h-11 text-[13px]"/>
                      <FieldDescription className="text-[11px]">Nome visível no diretório administrativo, entre 3 e 100 caracteres.</FieldDescription>
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="company-phone">Telefone <span className="font-normal text-muted-foreground">(opcional)</span></FieldLabel>
                      <Input id="company-phone" type="tel" autoComplete="tel" inputMode="tel" maxLength={25}
                        placeholder="(17) 99999-9999" value={phone}
                        aria-invalid={Boolean(validationError) && !companyPhoneValid}
                        onChange={event => {setPhone(event.target.value);setValidationError("")}}
                        className="h-11 text-[13px]"/>
                      <FieldDescription className="text-[11px]">Telefone de contato da empresa. Pode ser cadastrado depois.</FieldDescription>
                    </Field>
                    <div className="flex items-start gap-2 rounded-xl border border-border/80 bg-muted/25 p-4 text-[12px] leading-relaxed text-muted-foreground">
                      <Building2 className="mt-0.5 size-4 shrink-0 text-primary"/>
                      O cadastro receberá identificador próprio e configurações iniciais automaticamente.
                    </div>
                  </FieldGroup>}

                  {step === 3 && <FieldGroup className="gap-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">Etapa opcional</Badge>
                      <span className="text-[11px] text-muted-foreground">Para convidar, preencha ambos os campos.</span>
                    </div>
                    <Field>
                      <FieldLabel htmlFor="company-owner-email"><Mail className="size-3.5"/> E-mail do proprietário</FieldLabel>
                      <Input id="company-owner-email" type="email" autoComplete="email" maxLength={254}
                        aria-label="E-mail do primeiro proprietário" value={ownerEmail}
                        aria-invalid={Boolean(validationError) && ownerRequested && !emailPattern.test(ownerEmail.trim())}
                        placeholder="responsavel@empresa.com"
                        onChange={event => {setOwnerEmail(event.target.value);setValidationError("")}}
                        className="h-11 text-[13px]"/>
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="company-owner-phone"><Phone className="size-3.5"/> WhatsApp internacional</FieldLabel>
                      <Input id="company-owner-phone" type="tel" inputMode="tel" autoComplete="tel"
                        aria-label="WhatsApp do primeiro proprietário" maxLength={40}
                        aria-invalid={Boolean(validationError) && ownerRequested && !whatsappPattern.test(ownerPhone.trim())}
                        placeholder="+5516999999999" value={ownerPhone}
                        onChange={event => {setOwnerPhone(event.target.value);setValidationError("")}}
                        className="h-11 text-[13px]"/>
                      <FieldDescription className="text-[11px]">Informe o número com DDI e DDD, como +5516999999999.</FieldDescription>
                    </Field>
                    <div className="flex items-start gap-2 rounded-xl border border-border/80 bg-muted/25 p-4 text-[11px] leading-relaxed text-muted-foreground">
                      <LockKeyhole className="mt-0.5 size-4 shrink-0 text-primary"/>
                      O convite é de uso único e será exibido após a criação para que você o envie com segurança. Não enviamos mensagens automaticamente.
                    </div>
                  </FieldGroup>}

                  {step === 4 && <div className="flex flex-col gap-4">
                    {plansLoading ? <Skeleton className="h-12 w-full" /> : <>
                      <Field>
                        <FieldLabel htmlFor="company-plan">Plano da empresa</FieldLabel>
                        <Select value={canAssignPlan ? planCode : ""} onValueChange={value => {
                          setPlanCode(value)
                          setValidationError("")
                        }} disabled={!canAssignPlan || availablePlans.length === 0}>
                          <SelectTrigger id="company-plan" aria-label="Plano da empresa"
                            className="h-11 w-full text-[13px]">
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
                        <FieldDescription className="text-[11px]">
                          Os planos disponíveis são carregados do catálogo administrativo atual.
                        </FieldDescription>
                      </Field>
                    </>}
                    {plansError && <div role="alert" className="flex flex-col gap-2 rounded-xl border border-destructive/20 p-4">
                      <p className="text-[12px] text-destructive">{plansError}</p>
                      <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => {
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
                      <p role="alert" className="text-[12px] text-destructive">
                        Não há planos ativos. Cadastre um plano no Financeiro para continuar.
                      </p>}
                    {!canAssignPlan ? <div className="flex items-start gap-3 rounded-xl border border-border/80 bg-muted/20 p-4 text-[12px] leading-relaxed text-muted-foreground">
                      <Info className="mt-0.5 size-4 shrink-0 text-primary"/>
                      Somente proprietários da plataforma podem atribuir um plano inicial. A empresa será cadastrada sem licença.
                    </div> : selectedPlan ? (
                      <Card className="gap-0 border-primary/15 bg-muted/20 py-0 shadow-none">
                        <CardHeader className="gap-2 px-4 pb-3 pt-4">
                          <div className="flex items-center justify-between gap-2">
                            <CardTitle className="text-[15px]">{selectedPlan.name}</CardTitle>
                            <Badge variant="outline">Versão {selectedPlan.version}</Badge>
                          </div>
                          <CardDescription className="text-[11px]">Plano selecionado para o cadastro</CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-3 px-4 pb-4">
                          <p className="text-[25px] font-semibold tracking-tight tabular-nums">
                            {money.format(selectedPlan.monthlyCents / 100)}
                            <span className="ml-1 text-[12px] font-normal text-muted-foreground">/mês (referência)</span>
                          </p>
                          <Separator/>
                          <div className="flex items-start gap-2 text-[12px] leading-relaxed text-muted-foreground">
                            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary"/>
                            Avaliação técnica por 14 dias, sem cobrança ou renovação automática.
                          </div>
                          <p className="text-[11px] leading-relaxed text-muted-foreground">
                            O plano não libera funcionalidades operacionais que ainda não foram implementadas.
                          </p>
                        </CardContent>
                      </Card>
                    ) : null}
                  </div>}

                  {step === 5 && <div className="flex flex-col gap-4">
                    <Card className="gap-0 border-border/80 bg-white py-0 shadow-none">
                      <CardHeader className="gap-1 px-4 pb-3 pt-4">
                        <div className="flex items-center gap-2">
                          <Sparkles className="size-4 text-primary" aria-hidden="true"/>
                          <CardTitle className="text-[14px]">Resumo do cadastro</CardTitle>
                        </div>
                        <CardDescription className="text-xs">
                          Confira as escolhas antes de confirmar.
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="flex flex-col gap-3 px-4 pb-5 text-[12px]">
                        <div className="flex justify-between gap-3"><span className="text-muted-foreground">Empresa</span><strong className="min-w-0 break-words text-right">{name.trim()}</strong></div>
                        <Separator/>
                        <div className="flex justify-between gap-3"><span className="text-muted-foreground">Produto</span><strong>Planora Food</strong></div>
                        <Separator/>
                        <div className="flex justify-between gap-3"><span className="text-muted-foreground">Telefone</span><strong className="text-right">{phone.trim() || "Não informado"}</strong></div>
                        <Separator/>
                        <div className="flex justify-between gap-3"><span className="text-muted-foreground">Proprietário</span><strong className="max-w-[65%] break-all text-right">{ownerRequested ? ownerEmail.trim() : "Convidar depois"}</strong></div>
                        <Separator/>
                        <div className="flex justify-between gap-3"><span className="text-muted-foreground">Plano</span><strong className="text-right">{canAssignPlan ? (selectedPlan?.name ?? "A selecionar") : "Sem licença inicial"}</strong></div>
                      </CardContent>
                    </Card>
                    <div className="flex items-start gap-3 rounded-xl border border-primary/15 bg-primary/[0.035] p-4">
                      <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary"/>
                      <div className="flex flex-col gap-1">
                        <p className="text-[12px] font-semibold">Provisionamento automático e seguro</p>
                        <p className="text-[11px] leading-relaxed text-muted-foreground">
                          Após confirmar, será criado um workspace técnico isolado e vazio.
                          {canAssignPlan ? " O plano selecionado iniciará uma avaliação de 14 dias, sem cobrança." :
                            " A licença poderá ser atribuída posteriormente por um proprietário da plataforma."}
                        </p>
                      </div>
                    </div>
                  </div>}

                  {validationError && <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-[12px] text-destructive">
                    {validationError}
                  </p>}
                </section>
              </div>

              <footer className="flex shrink-0 flex-col-reverse gap-2 border-t border-border/70 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-7 sm:py-4">
                <div className="flex w-full items-center justify-between gap-1.5 sm:w-auto sm:justify-start">
                  <Button type="button" variant="ghost" size="sm" onClick={() => changeOpen(false)}
                    className="h-10 px-2.5 text-[12px]">Cancelar</Button>
                  {step > 1 && <Button type="button" variant="outline" size="sm" onClick={previousStep}
                    className="h-10 gap-1.5 px-3 text-[12px]">
                    <ArrowLeft className="size-3.5" aria-hidden="true"/> Voltar
                  </Button>}
                </div>
                {step < 5 ? <Button type="submit" size="sm"
                  className="h-10 w-full gap-1.5 px-4 text-[12px] sm:w-auto sm:px-5">
                  Continuar <ArrowRight className="size-3.5" aria-hidden="true"/>
                </Button> : <Button type="submit" disabled={!eligible}
                  className="h-10 w-full gap-1.5 px-3 text-[12px] sm:w-auto sm:px-5">
                  Criar empresa <ArrowRight className="size-4" aria-hidden="true"/>
                </Button>}
              </footer>
            </form>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={phase !== "editing"} onOpenChange={next => {
        if (next || inFlight.current) return
        if (phase === "success") finish()
        else if (phase === "error") {clearState(); onOpenChange(false)}
      }}>
        <DialogContent data-company-create-progress showCloseButton={phase !== "creating"}
          onEscapeKeyDown={event => { if (inFlight.current) event.preventDefault() }}
          onInteractOutside={event => { if (inFlight.current) event.preventDefault() }}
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
              {apiErrorCode === "IDEMPOTENCY_CONFLICT"
                ? "Há um conflito com uma tentativa anterior. Confira a lista de empresas antes de tentar criar outra."
                : "A operação não foi confirmada. Tente novamente com a mesma chave para evitar cadastros duplicados."}
            </DialogDescription>
            <p role="alert" className="w-full rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-left text-[12px] text-destructive">{error}</p>
            {apiErrorCode === "IDEMPOTENCY_CONFLICT" ? (
              <Button type="button" className="h-10 w-full" onClick={() => {
                clearState()
                onOpenChange(false)
              }}>Fechar e conferir empresas</Button>
            ) : <div className="flex w-full flex-col gap-2 sm:flex-row">
              <Button type="button" variant="outline" className="h-10 flex-1" onClick={backToForm}>Voltar e revisar</Button>
              <Button type="button" className="h-10 flex-1" disabled={!pending.current}
                onClick={() => {if (pending.current) void create(pending.current)}}>
                <LoaderCircle className="size-4" aria-hidden="true"/> Tentar novamente
              </Button>
            </div>}
          </> : null}
        </DialogContent>
      </Dialog>
    </>
  )
}

