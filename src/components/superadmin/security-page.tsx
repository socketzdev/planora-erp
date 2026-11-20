import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react"
import {
  Activity, AlertCircle, ArrowDownToLine, Check, CheckCheck, CheckCircle2, CircleHelp,
  Clock3, Copy, Eye, EyeOff, Fingerprint, KeyRound, Laptop, LockKeyhole,
  LogOut, MessageCircle, RefreshCw, Shield, ShieldAlert, ShieldCheck, ShieldOff,
  Smartphone, Sparkles, X,
  type LucideIcon,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { AuthApiError, authClient, type SecurityOverview } from "@/lib/auth-client"
import qrcode from "@/lib/qrcode.js"
import { WhatsappSecurity } from "@/components/superadmin/whatsapp-security"

type MfaEnrollment = { secret: string; otpauthUrl: string; expiresInSeconds: number }
type BusyAction = "start" | "confirm" | "rotate" | "disable" | "password" | "logout" | ""
type SensitiveAction = "rotate" | "disable"

const auditLabels: Record<string, { label: string; detail: string; kind: "ok" | "warn" | "neutral" }> = {
  "auth.login_success": { label: "Acesso com senha", detail: "Autenticação realizada com sua senha", kind: "ok" },
  "auth.whatsapp_login": { label: "Acesso por WhatsApp", detail: "Login confirmado com código", kind: "ok" },
  "auth.login_failed": { label: "Tentativa de acesso recusada", detail: "Credenciais não verificadas", kind: "warn" },
  "auth.mfa_failed": { label: "Código inválido", detail: "Falha na verificação do autenticador", kind: "warn" },
  "auth.sensitive_password_failed": { label: "Senha de confirmação recusada", detail: "Ação sensível não autorizada", kind: "warn" },
  "auth.sensitive_factor_failed": { label: "Verificação adicional recusada", detail: "Ação sensível não autorizada", kind: "warn" },
  "auth.password_changed": { label: "Senha alterada", detail: "As sessões anteriores foram encerradas", kind: "ok" },
  "auth.password_reset_by_operator": { label: "Senha redefinida", detail: "Recuperação administrativa registrada", kind: "neutral" },
  "auth.mfa_enrollment_started": { label: "Configuração iniciada", detail: "Início do vínculo com o autenticador", kind: "neutral" },
  "auth.mfa_enabled": { label: "Autenticador ativado", detail: "Verificação em duas etapas habilitada", kind: "ok" },
  "auth.mfa_disabled": { label: "Autenticador desativado", detail: "Verificação em duas etapas removida", kind: "warn" },
  "auth.mfa_disabled_by_operator": { label: "Autenticador redefinido", detail: "Alteração feita pelo operador autorizado", kind: "warn" },
  "auth.mfa_recovery_rotated": { label: "Códigos renovados", detail: "Os códigos anteriores foram invalidados", kind: "ok" },
  "auth.sessions_revoked": { label: "Sessões encerradas", detail: "Todas as sessões anteriores foram revogadas", kind: "ok" },
  "auth.whatsapp_linked": { label: "WhatsApp vinculado", detail: "Telefone associado à conta", kind: "ok" },
  "auth.whatsapp_unlinked": { label: "WhatsApp desvinculado", detail: "Telefone removido da conta", kind: "warn" },
}

function formatDate(stamp: number) {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(stamp))
}

function LocalQr({ value }: { value: string }) {
  const code = useMemo(() => {
    const qr = qrcode(0, "M")
    qr.addData(value, "Byte")
    qr.make()
    return qr
  }, [value])
  const count = code.getModuleCount()
  const modules: string[] = []
  for (let row = 0; row < count; row++) {
    for (let column = 0; column < count; column++) {
      if (code.isDark(row, column)) modules.push("M" + (column + 4) + " " + (row + 4) + "h1v1h-1z")
    }
  }
  return (
    <svg viewBox={"0 0 " + (count + 8) + " " + (count + 8)}
      role="img" aria-label="QR Code para configurar seu aplicativo autenticador"
      className="size-[208px] max-w-full rounded-xl bg-white p-3" shapeRendering="crispEdges">
      <rect width={count + 8} height={count + 8} fill="white" />
      <path d={modules.join(" ")} fill="#17241b" />
    </svg>
  )
}

function Panel({ icon: Icon, title, description, children, action, id }: {
  icon: LucideIcon; title: string; description: string; children: ReactNode; action?: ReactNode; id?: string
}) {
  return (
    <Card id={id} className="scroll-mt-6 gap-0 overflow-hidden rounded-[22px] border-[#e8ece9] bg-white py-0 shadow-[0_5px_24px_-18px_rgba(18,41,27,0.14)]">
      <CardHeader className="gap-1 border-b border-[#f0f2f0] px-5 py-5 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-[13px] border border-[#e6eee8] bg-[#f5faf6] text-[#28764c]">
              <Icon className="size-[19px]" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-1">
              <CardTitle className="text-[15px] font-semibold tracking-[-0.015em] text-[#16231a]">{title}</CardTitle>
              <CardDescription className="max-w-[500px] text-[12px] leading-relaxed">{description}</CardDescription>
            </div>
          </div>
          {action}
        </div>
      </CardHeader>
      <CardContent className="px-5 py-5 sm:px-6">{children}</CardContent>
    </Card>
  )
}

function StatusItem({ icon: Icon, label, value, healthy }: {
  icon: LucideIcon; label: string; value: string; healthy: boolean | null
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-[#eef1ee] bg-white px-3 py-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-[#f5f8f5]">
        <Icon className="size-[17px] text-[#5e7567]" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11px] text-[#708075]">{label}</p>
        <p className="truncate text-[12px] font-semibold text-[#1b2a20]">{value}</p>
      </div>
      {healthy === true && <CheckCircle2 aria-label="Configurado" className="size-4 shrink-0 text-[#23915b]" />}
      {healthy === false && <AlertCircle aria-label="Requer atenção" className="size-4 shrink-0 text-[#c68d35]" />}
    </div>
  )
}

function PasswordField({ id, label, value, onChange, disabled, autoComplete = "current-password", minLength, maxLength, placeholder }: {
  id: string; label: string; value: string; onChange: (value: string) => void; disabled: boolean;
  autoComplete?: string; minLength?: number; maxLength?: number; placeholder?: string
}) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-[12px] font-medium text-[#29372e]">{label}</label>
      <div className="relative">
        <Input id={id} type={visible ? "text" : "password"} autoComplete={autoComplete}
          value={value} onChange={event => onChange(event.target.value)}
          disabled={disabled} minLength={minLength} maxLength={maxLength}
          placeholder={placeholder} required
          className="h-10 rounded-[11px] border-[#e4e9e4] bg-white pr-11 text-[13px]" />
        <button type="button" disabled={disabled} onClick={() => setVisible(prev => !prev)}
          aria-label={visible ? "Ocultar " + label.toLowerCase() : "Mostrar " + label.toLowerCase()}
          aria-pressed={visible}
          className="absolute inset-y-0 right-1 flex w-9 items-center justify-center rounded-lg text-[#849189] transition-colors hover:bg-[#f5f8f5] hover:text-[#243d2d] focus-visible:outline-2 focus-visible:outline-[#68ae83]">
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
    </div>
  )
}

function FactorField({ id, label, value, onChange, disabled, sixDigits = false }: {
  id: string; label: string; value: string; onChange: (v: string) => void; disabled: boolean; sixDigits?: boolean
}) {
  return <div className="space-y-1.5">
    <label htmlFor={id} className="text-[12px] font-medium text-[#29372e]">{label}</label>
    <Input id={id} type="text" inputMode={sixDigits ? "numeric" : "text"} autoComplete="one-time-code"
      value={value} onChange={event => onChange(event.target.value)}
      required minLength={sixDigits ? 6 : undefined} maxLength={sixDigits ? 6 : 32}
      pattern={sixDigits ? "[0-9]{6}" : undefined}
      disabled={disabled} placeholder={sixDigits ? "000 000" : "Código de 6 dígitos ou recuperação"}
      className="h-10 rounded-[11px] border-[#e4e9e4] bg-white text-[13px]" />
  </div>
}

function shortPhone(phone: string) {
  return "•••• " + phone.slice(-4)
}

function problemMessage(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação."
}

export function SecurityPage({ onAccessRevoked, refreshKey, mfaMandatory = false, onMfaEnabled }: {
  onAccessRevoked: () => void; refreshKey: number; mfaMandatory?: boolean; onMfaEnabled?: () => void
}) {
  const [overview, setOverview] = useState<SecurityOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState<BusyAction>("")
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [enrollment, setEnrollment] = useState<MfaEnrollment | null>(null)
  const [enrollPassword, setEnrollPassword] = useState("")
  const [enrollCode, setEnrollCode] = useState("")
  const [actionPassword, setActionPassword] = useState("")
  const [actionCode, setActionCode] = useState("")
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
  const [codeCopied, setCodeCopied] = useState(false)
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [currentPassword, setCurrentPassword] = useState("")
  const [passwordCode, setPasswordCode] = useState("")
  const [danger, setDanger] = useState<"logout" | "disable" | null>(null)
  const [logoutPassword, setLogoutPassword] = useState("")
  const [logoutCode, setLogoutCode] = useState("")

  useEffect(() => {
    let live = true
    setLoading(true)
    setError("")
    authClient.securityOverview().then(data => {
      if (live) setOverview(data)
    }).catch(reason => {
      if (!live) return
      setOverview(null)
      if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN"].includes(reason.code)) onAccessRevoked()
      else setError(problemMessage(reason))
    }).finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [onAccessRevoked, refreshKey, revision])

  function fail(reason: unknown) {
    if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN"].includes(reason.code)) {
      onAccessRevoked()
      return
    }
    setError(problemMessage(reason))
  }
  function beginOperation(action: BusyAction) {
    setBusy(action)
    setError("")
    setNotice("")
  }
  function updateMfa(enabled: boolean, codes: number) {
    setOverview(prev => prev ? {...prev,mfaEnabled:enabled,remainingRecoveryCodes:codes} : prev)
  }
  function acknowledgeCodes() {
    setRecoveryCodes([])
    setCodeCopied(false)
    // Mandatory enrollment must remain visible until the one-time codes
    // have been acknowledged. Navigating earlier would destroy them.
    if (mfaMandatory && overview?.mfaEnabled) onMfaEnabled?.()
  }

  async function begin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !overview) return
    beginOperation("start")
    try {
      const result = await authClient.mfaStart(enrollPassword)
      setEnrollment(result)
      setEnrollPassword("")
    } catch (reason) { fail(reason) }
    finally { setBusy("") }
  }
  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !enrollment || !/^\d{6}$/.test(enrollCode.trim())) return
    beginOperation("confirm")
    try {
      const result = await authClient.mfaConfirm(enrollCode.trim())
      setRecoveryCodes(result.recoveryCodes)
      updateMfa(true,result.recoveryCodes.length)
      setEnrollment(null)
      setEnrollCode("")
      setNotice("Autenticador ativado. Salve os códigos de recuperação antes de continuar.")
    } catch (reason) { fail(reason) }
    finally { setBusy("") }
  }
  async function manage(action: SensitiveAction) {
    if (busy || !actionPassword || !actionCode) return
    beginOperation(action)
    try {
      if (action === "rotate") {
        const result = await authClient.mfaRotate(actionPassword, actionCode.trim())
        setRecoveryCodes(result.recoveryCodes)
        setCodeCopied(false)
        updateMfa(true,result.recoveryCodes.length)
        setNotice("Novos códigos emitidos. Os anteriores foram invalidados.")
      } else {
        await authClient.mfaDisable(actionPassword, actionCode.trim())
        setRecoveryCodes([])
        setEnrollment(null)
        updateMfa(false,0)
        setNotice("Autenticador desativado. Sua sessão foi renovada pelo servidor.")
        setRevision(v=>v+1)
      }
      setDanger(null)
    } catch (reason) { fail(reason) }
    finally { setActionPassword(""); setActionCode(""); setBusy("") }
  }
  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !overview) return
    if (newPassword !== confirmPassword) {
      setError("A confirmação não corresponde à nova senha.")
      return
    }
    if (currentPassword === newPassword) {
      setError("Escolha uma senha diferente da atual.")
      return
    }
    beginOperation("password")
    try {
      await authClient.changePassword(currentPassword,newPassword,passwordCode.trim())
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); setPasswordCode("")
      onAccessRevoked()
    } catch (reason) { fail(reason) }
    finally { setBusy("") }
  }
  async function logoutAll(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !overview) return
    beginOperation("logout")
    try {
      await authClient.logoutAll(logoutPassword,logoutCode.trim())
      setLogoutPassword(""); setLogoutCode(""); setDanger(null)
      onAccessRevoked()
    } catch (reason) { fail(reason) }
    finally { setBusy("") }
  }
  async function copyRecovery() {
    try {
      await navigator.clipboard.writeText(recoveryCodes.join("\n"))
      setCodeCopied(true)
      setNotice("Códigos copiados. Salve-os em um gerenciador seguro, fora desta conversa ou navegador.")
    } catch {
      setError("Não foi possível copiar automaticamente. Selecione os códigos e salve em um lugar seguro.")
    }
  }

  const isMfaEnabled=Boolean(overview?.mfaEnabled)
  const remaining=overview?.remainingRecoveryCodes??0
  const isBusy=busy!==""
  const linked=Boolean(overview?.whatsapp.phone)
  const hasRecoveryCodes=recoveryCodes.length>0

  return (
    <section className="mx-auto w-full max-w-[1240px] space-y-6 pb-10" aria-label="Segurança da conta" data-planora-security-redesign>
      <div className="relative overflow-hidden rounded-[23px] border border-[#e6ede8] bg-[linear-gradient(115deg,#f1faef_0%,#fbfdf9_42%,#ffffff_78%)] px-5 py-7 sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute -right-12 -top-32 size-80 rounded-full border-[38px] border-[#cceecb]/30" aria-hidden="true" />
        <div className="relative flex flex-wrap items-start justify-between gap-5">
          <div className="min-w-0 max-w-[680px]">
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#d9ebda] bg-white/90 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#33804c]">
              <Shield className="size-3.5" aria-hidden="true" /> Central de proteção
            </p>
            <h1 className="text-[27px] font-semibold tracking-[-0.045em] text-[#16271c] sm:text-[34px]">Segurança da conta</h1>
            <p className="mt-2 max-w-xl text-[13px] leading-[1.8] text-[#64786a]">
              Seus acessos, credenciais e métodos de verificação em um só lugar.
              Tudo conectado aos dados reais da sua conta Planora.
            </p>
            {overview && <div className="mt-5 flex flex-wrap items-center gap-2">
              <Badge variant={isMfaEnabled ? "success" : "outline"}>
                {isMfaEnabled ? <CheckCircle2 /> : <ShieldAlert />}
                {isMfaEnabled ? "Autenticador ativo" : "Autenticador pendente"}
              </Badge>
              <Badge variant="outline"><LockKeyhole /> Sessões protegidas</Badge>
              {mfaMandatory && <Badge variant="outline">MFA obrigatório</Badge>}
            </div>}
          </div>
          <Button variant="outline" size="sm" type="button"
            disabled={loading || isBusy}
            onClick={()=>setRevision(v=>v+1)}
            className="relative gap-2 rounded-xl border-[#dbe8dc] bg-white text-[#36553e] hover:bg-white/70">
            <RefreshCw className={"size-3.5 " + (loading?"animate-spin":"")}/>
            Atualizar dados
          </Button>
        </div>
      </div>

      {error && <div role="alert" className="flex items-start gap-2 rounded-[14px] border border-[#f1cfce] bg-[#fff8f7] px-4 py-3 text-[12px] text-[#a83e3e]">
        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true"/><p className="flex-1">{error}</p>
        <button type="button" onClick={()=>setError("")} aria-label="Fechar erro"><X className="size-4" /></button>
      </div>}
      {notice && <div role="status" className="flex items-start gap-2 rounded-[14px] border border-[#d5ead9] bg-[#f6fcf7] px-4 py-3 text-[12px] text-[#257047]">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true"/><p className="flex-1">{notice}</p>
        <button type="button" onClick={()=>setNotice("")} aria-label="Dispensar aviso"><X className="size-4" /></button>
      </div>}

      {loading && !overview ? <div role="status" aria-label="Carregando informações de segurança" className="space-y-4">
        <div className="h-36 animate-pulse rounded-[22px] bg-[#f3f6f3]" />
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="h-72 animate-pulse rounded-[22px] bg-[#f3f6f3]" />
          <div className="h-72 animate-pulse rounded-[22px] bg-[#f3f6f3]" />
        </div>
        <p className="text-[12px] text-[#7b8e7f]">Carregando informações de segurança...</p>
      </div> : !overview ? (
        <Card className="rounded-[22px] border-[#e8ece9] bg-white py-9 shadow-none">
          <CardContent className="flex flex-col items-center gap-3 text-center">
            <ShieldAlert className="size-7 text-[#b28b42]" />
            <h2 className="text-[15px] font-semibold">Não foi possível consultar seus dados</h2>
            <p className="max-w-sm text-[12px] text-muted-foreground">Por segurança, as configurações ficaram indisponíveis até conseguirmos verificar sua conta.</p>
            <Button variant="outline" size="sm" onClick={()=>setRevision(v=>v+1)}>Tentar novamente</Button>
          </CardContent>
        </Card>
      ) : <>
        <div className="space-y-3 rounded-[22px] border border-[#e8ece9] bg-white p-5 sm:p-6" aria-label="Verificação de segurança">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold tracking-tight text-[#18291f]">Verificação de segurança</h2>
              <p className="mt-1 text-[12px] text-[#839187]">Conferência de controles reais da sua conta, sem pontuação artificial.</p>
            </div>
            <span className="flex items-center gap-1.5 text-[11px] text-[#708276]"><Activity className="size-3.5"/> Atualizado pelo servidor</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatusItem icon={Fingerprint} label="Segundo fator"
              value={isMfaEnabled?"Ativado":"Não configurado"} healthy={isMfaEnabled}/>
            <StatusItem icon={KeyRound} label="Recuperação"
              value={isMfaEnabled ? remaining+" códigos disponíveis":"Depende do autenticador"}
              healthy={isMfaEnabled ? remaining>0 : null}/>
            <StatusItem icon={Laptop} label="Sessões ativas"
              value={overview.sessionCount+" "+(overview.sessionCount===1?"sessão":"sessões")}
              healthy={null}/>
            <StatusItem icon={MessageCircle} label="WhatsApp"
              value={linked ? "Vinculado · "+shortPhone(overview.whatsapp.phone!) : overview.whatsapp.enabled ? "Disponível para vínculo" : "Integração não configurada"}
              healthy={linked?true:null}/>
          </div>
          {mfaMandatory && !isMfaEnabled && <p className="flex items-start gap-2 rounded-xl border border-[#f4e2c4] bg-[#fffaf1] p-3 text-[12px] leading-relaxed text-[#90682f]">
            <ShieldAlert className="mt-0.5 size-4 shrink-0"/> O autenticador é obrigatório para acessar as funções de Superadmin em produção.
          </p>}
        </div>

        <div className="flex flex-wrap gap-2 text-[12px]" aria-label="Atalhos das configurações de segurança">
          {[
            {href:"#security-mfa",label:"Autenticador",icon:Fingerprint},
            {href:"#security-whatsapp",label:"WhatsApp",icon:Smartphone},
            {href:"#security-password",label:"Senha",icon:LockKeyhole},
            {href:"#security-sessions",label:"Sessões",icon:Laptop},
            {href:"#security-activity",label:"Histórico",icon:Activity},
          ].map(item=><a key={item.href} href={item.href}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#e5ebe5] bg-white px-3.5 py-2 text-[#5f7365] transition-colors hover:border-[#b5d5bb] hover:bg-[#f9fcf9] hover:text-[#287149] focus-visible:outline-2 focus-visible:outline-[#7bb58e]">
            <item.icon className="size-3.5" aria-hidden="true"/>{item.label}</a>)}
        </div>

        {hasRecoveryCodes && <div className="rounded-[22px] border border-[#c5e5cd] bg-[linear-gradient(135deg,#f1faf3,#ffffff_60%)] p-5 sm:p-6" aria-label="Códigos de recuperação gerados">
          <div className="mb-4 flex flex-wrap items-start gap-3">
            <span className="rounded-xl bg-white p-2.5 text-[#21824d]"><KeyRound className="size-5"/></span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-semibold text-[#21422d]">Guarde seus códigos de recuperação</h2>
              <p className="mt-1 text-[12px] leading-relaxed text-[#52715b]">
                Cada código funciona somente uma vez. Esta é a única exibição do conjunto recém-gerado.
                Salve em um gerenciador de senhas, fora desta página.
              </p>
            </div>
          </div>
          <div className="grid gap-2 rounded-[15px] border border-[#daeadc] bg-white p-4 font-mono text-[12px] tracking-[0.025em] text-[#25382b] sm:grid-cols-2">
            {recoveryCodes.map(code=><code key={code} className="select-text break-all">{code}</code>)}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={()=>void copyRecovery()} className="rounded-xl bg-white">
              {codeCopied?<Check className="size-3.5"/>:<Copy className="size-3.5"/>}
              {codeCopied?"Códigos copiados":"Copiar códigos"}
            </Button>
            <Button type="button" size="sm" onClick={acknowledgeCodes} className="rounded-xl">
              <CheckCheck className="size-3.5"/> Já guardei os códigos
            </Button>
          </div>
        </div>}

        <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_350px]">
          <div className="min-w-0 space-y-5">
            <Panel id="security-mfa" icon={Fingerprint} title="Autenticação em duas etapas"
              description={mfaMandatory?"Obrigatória para administradores globais. O aplicativo autenticador protege alterações e acessos.":"Adicione uma confirmação independente da sua senha para proteger acessos e alterações."}
              action={<Badge variant={isMfaEnabled?"success":"outline"}>{isMfaEnabled?"Ativado":"Não ativado"}</Badge>}>
              {isMfaEnabled ? (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-start gap-3 rounded-[14px] border border-[#dceee1] bg-[#f6fbf7] p-4">
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-[#2b9257]" />
                    <div className="flex-1 space-y-1">
                      <p className="text-[13px] font-semibold text-[#2b6a44]">Seu autenticador está ativo</p>
                      <p className="text-[12px] leading-relaxed text-[#698371]">
                        Códigos de uso único protegem novas sessões e operações sensíveis.
                        Você possui <strong>{remaining} {remaining===1?"código":"códigos"}</strong> de recuperação restantes.
                      </p>
                    </div>
                  </div>
                  {remaining===0 && <p role="note" className="rounded-xl border border-[#f0d6a9] bg-[#fffbf3] p-3 text-[12px] text-[#966d30]">
                    Você não possui códigos de recuperação. Gere um novo conjunto para evitar perder acesso ao autenticador.
                  </p>}
                  <div className="space-y-1">
                    <p className="text-[12px] font-semibold text-[#263b2b]">Gerenciar método de acesso</p>
                    <p className="text-[12px] text-[#87978b]">Confirme sua identidade antes de alterar ou renovar sua proteção.</p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <PasswordField id="mfa-action-password" label="Senha atual" value={actionPassword}
                      onChange={setActionPassword} disabled={isBusy}/>
                    <FactorField id="mfa-action-code" label="Código do autenticador ou recuperação" value={actionCode}
                      onChange={setActionCode} disabled={isBusy}/>
                  </div>
                  <div className="flex flex-wrap gap-2 border-t border-[#eef1ee] pt-4">
                    <Button type="button" size="sm" variant="outline" disabled={isBusy||!actionPassword||!actionCode||hasRecoveryCodes}
                      onClick={()=>void manage("rotate")} className="rounded-xl">
                      <RefreshCw className="size-3.5"/> Gerar novos códigos
                    </Button>
                    {!mfaMandatory && <Button type="button" size="sm" variant="outline"
                      disabled={isBusy||!actionPassword||!actionCode}
                      onClick={()=>setDanger("disable")} className="rounded-xl text-[#9d514c] hover:text-[#9d514c]">
                      <ShieldOff className="size-3.5"/> Desativar autenticador
                    </Button>}
                  </div>
                </div>
              ) : enrollment ? (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">Etapa 1 de 2</Badge>
                    <span className="text-[12px] text-[#819086]">Escaneie o código e confirme o aplicativo</span>
                  </div>
                  <div className="flex flex-col items-start gap-5 rounded-[18px] border border-[#e5eee6] bg-[#fcfdfb] p-4 sm:flex-row sm:items-center">
                    <div className="rounded-2xl border border-[#e1e9e2] bg-white p-1">
                      <LocalQr value={enrollment.otpauthUrl}/>
                    </div>
                    <div className="min-w-0 space-y-3">
                      <p className="text-[13px] font-semibold text-[#27412f]">Escaneie com seu autenticador</p>
                      <p className="text-[12px] leading-relaxed text-[#728577]">
                        Google Authenticator, Microsoft Authenticator ou outro app TOTP.
                        O código QR é válido por aproximadamente dez minutos.
                      </p>
                      <div className="space-y-1">
                        <p className="text-[11px] font-medium text-[#566e5d]">Chave para configuração manual</p>
                        <code className="block select-all break-all rounded-lg border border-[#e5ece6] bg-white px-3 py-2 text-[12px] text-[#1a3826]">
                          {enrollment.secret}
                        </code>
                      </div>
                      <p className="text-[11px] text-[#728577]">
                        O QR Code é gerado somente no seu navegador, sem serviços de imagens externos.
                      </p>
                    </div>
                  </div>
                  <form onSubmit={confirm} className="max-w-sm space-y-3">
                    <FactorField id="mfa-confirm-code" label="2. Confirme o código de 6 dígitos" value={enrollCode}
                      onChange={setEnrollCode} disabled={isBusy} sixDigits/>
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" size="sm" className="rounded-xl" disabled={isBusy||!/^\d{6}$/.test(enrollCode.trim())}>
                        <ShieldCheck className="size-3.5"/> Ativar autenticador
                      </Button>
                      <Button type="button" size="sm" variant="outline" className="rounded-xl"
                        disabled={isBusy} onClick={()=>{setEnrollment(null);setEnrollCode("");setError("")}}>
                        Cancelar configuração
                      </Button>
                    </div>
                  </form>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="grid gap-3 sm:grid-cols-3">
                    {[
                      {step:"01",title:"Confirme sua senha",detail:"Só você pode iniciar o vínculo."},
                      {step:"02",title:"Escaneie o QR Code",detail:"Vincule um autenticador TOTP."},
                      {step:"03",title:"Guarde os códigos",detail:"Prepare o acesso de recuperação."},
                    ].map(item=><div key={item.step} className="rounded-[14px] border border-[#edf0ed] bg-[#fafcf9] p-3.5">
                      <p className="text-[11px] font-bold tracking-wide text-[#6ca17a]">{item.step}</p>
                      <p className="mt-2 text-[12px] font-semibold text-[#27372b]">{item.title}</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#8a9a8d]">{item.detail}</p>
                    </div>)}
                  </div>
                  <form onSubmit={begin} className="flex max-w-[440px] flex-col gap-3">
                    <PasswordField id="mfa-enroll-password" label="Confirme sua senha para começar"
                      value={enrollPassword} onChange={setEnrollPassword} disabled={isBusy}/>
                    <Button type="submit" size="sm" disabled={isBusy||!enrollPassword} className="self-start rounded-xl">
                      <Fingerprint className="size-3.5"/> Configurar autenticador
                    </Button>
                  </form>
                </div>
              )}
            </Panel>

            <div id="security-whatsapp" className="scroll-mt-6">
              <WhatsappSecurity mfaEnabled={isMfaEnabled} onAccessRevoked={onAccessRevoked}
                onStatusChanged={()=>setRevision(v=>v+1)}/>
            </div>

            <Panel id="security-password" icon={LockKeyhole} title="Alterar senha"
              description="Substitua sua senha de acesso. Após a alteração, todas as sessões serão encerradas por segurança."
              action={<Badge variant="outline"><ShieldCheck/> Proteção ativa</Badge>}>
              <form onSubmit={changePassword} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <PasswordField id="security-current-password" label="Senha atual" value={currentPassword}
                    onChange={setCurrentPassword} disabled={isBusy}/>
                  {isMfaEnabled && <FactorField id="security-password-code" label="Código do autenticador ou recuperação"
                    value={passwordCode} onChange={setPasswordCode} disabled={isBusy}/>}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <PasswordField id="security-new-password" label="Nova senha" value={newPassword}
                    autoComplete="new-password" minLength={12} maxLength={128}
                    onChange={setNewPassword} disabled={isBusy}/>
                  <PasswordField id="security-confirm-password" label="Confirme a nova senha" value={confirmPassword}
                    autoComplete="new-password" minLength={12} maxLength={128}
                    onChange={setConfirmPassword} disabled={isBusy}/>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eef1ee] pt-4">
                  <p className="max-w-sm text-[11px] leading-relaxed text-[#89968c]">Use entre 12 e 128 caracteres e evite reutilizar senhas. A alteração solicitará um novo login.</p>
                  <Button type="submit" size="sm" disabled={isBusy||newPassword.length<12||newPassword!==confirmPassword}
                    className="rounded-xl"><LockKeyhole className="size-3.5"/> Atualizar senha</Button>
                </div>
              </form>
            </Panel>
          </div>

          <aside className="min-w-0 space-y-5">
            <Panel id="security-sessions" icon={Laptop} title="Sessões ativas"
              description="Acessos válidos da sua conta. Informações de dispositivo ou IP não são coletadas."
              action={<Badge variant="outline">{overview.sessionCount}</Badge>}>
              <div className="space-y-3">
                {overview.sessions.length ? overview.sessions.map((session,index)=>(
                  <div key={session.createdAt+"-"+index} className="flex gap-3 rounded-[14px] border border-[#edf0ed] px-3 py-3.5">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#f2f7f3] text-[#548265]">
                      {session.current ? <Laptop className="size-4"/> : <Clock3 className="size-4"/>}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-[12px] font-semibold text-[#28392d]">{session.current?"Sessão atual":"Outra sessão"}</p>
                        {session.current && <Badge variant="success">Este navegador</Badge>}
                      </div>
                      <p className="mt-1 text-[11px] text-[#849387]">Última atividade: {formatDate(session.lastSeenAt)}</p>
                      <p className="mt-0.5 text-[11px] text-[#849387]">Criada em {formatDate(session.createdAt)}</p>
                    </div>
                  </div>
                )) : <p className="text-[12px] text-[#8a978e]">Nenhuma sessão ativa encontrada.</p>}
                {overview.sessionCount>overview.sessions.length && <p className="text-[11px] text-[#8b988d]">Exibindo as 20 sessões mais recentes.</p>}
                <div className="border-t border-[#edf0ed] pt-4">
                  <Button type="button" variant="outline" size="sm" className="w-full justify-center rounded-xl"
                    onClick={()=>setDanger("logout")} disabled={isBusy}>
                    <LogOut className="size-3.5"/> Encerrar todas as sessões
                  </Button>
                  <p className="mt-2 text-[11px] leading-relaxed text-[#95a097]">
                    Exige senha e segundo fator, quando ativo. Você terá que entrar novamente.
                  </p>
                </div>
              </div>
            </Panel>

            <Panel id="security-activity" icon={Activity} title="Atividade recente"
              description="Eventos de autenticação registrados para esta conta, sem expor senhas, códigos ou tokens.">
              {overview.activity.length ? <ol className="space-y-0">
                {overview.activity.map((entry,index)=>{
                  const event=auditLabels[entry.event] ?? {label:"Atividade de segurança",detail:"Evento registrado na conta",kind:"neutral" as const}
                  return <li key={entry.event+"-"+entry.createdAt+"-"+index} className="relative flex gap-3 pb-5 last:pb-0">
                    {index<overview.activity.length-1 && <span aria-hidden="true" className="absolute left-[15px] top-9 h-[calc(100%-33px)] w-px bg-[#e8eee8]"/>}
                    <span className={"flex size-8 shrink-0 items-center justify-center rounded-full border " +
                      (event.kind==="ok"?"border-[#d9ebdc] bg-[#f4faf5] text-[#3f9960]":
                       event.kind==="warn"?"border-[#f3e5cb] bg-[#fffbf4] text-[#bb8e47]":"border-[#e7ece8] bg-[#f8faf8] text-[#85958a]")}>
                      {event.kind==="ok"?<Check className="size-3.5"/>:
                       event.kind==="warn"?<AlertCircle className="size-3.5"/>:<Clock3 className="size-3.5"/>}
                    </span>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <p className="text-[12px] font-medium text-[#304035]">{event.label}</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[#91a095]">{event.detail}</p>
                      <time dateTime={new Date(entry.createdAt).toISOString()} className="mt-1 block text-[10px] text-[#a0aca3]">
                        {formatDate(entry.createdAt)}
                      </time>
                    </div>
                  </li>
                })}
              </ol> : <div className="flex flex-col items-center gap-2 py-7 text-center">
                <Activity className="size-6 text-[#a8b6aa]"/>
                <p className="text-[12px] font-medium text-[#728175]">Nenhuma atividade recente</p>
                <p className="text-[11px] text-[#9aa69d]">Novos eventos aparecerão aqui automaticamente.</p>
              </div>}
            </Panel>
            <div className="flex gap-3 rounded-[18px] border border-[#e6eee7] bg-[#f9fcf9] p-4">
              <CircleHelp className="mt-0.5 size-4 shrink-0 text-[#548568]"/>
              <div className="space-y-1">
                <p className="text-[12px] font-semibold text-[#365941]">Se perdeu seu autenticador</p>
                <p className="text-[11px] leading-relaxed text-[#789080]">
                  Use um dos códigos de recuperação de uso único. Se não tiver nenhum, solicite assistência ao operador autorizado.
                </p>
              </div>
            </div>
          </aside>
        </div>
      </>}

      <Dialog open={danger!==null} onOpenChange={open=>{if(!open&&!isBusy){setDanger(null);setLogoutPassword("");setLogoutCode("")}}}>
        <DialogContent className="max-w-[430px] gap-4 border-[#e8ece9]">
          <div className="flex size-11 items-center justify-center rounded-[14px] bg-[#fff4ed] text-[#ba7847]">
            {danger==="logout"?<LogOut className="size-5"/>:<ShieldOff className="size-5"/>}
          </div>
          <DialogTitle className="pr-6 text-[18px] font-semibold">
            {danger==="logout"?"Encerrar todas as sessões":"Desativar autenticador"}
          </DialogTitle>
          <DialogDescription className="text-[12px] leading-relaxed">
            {danger==="logout"?
              "Isso encerrará também este navegador e cancelará os acessos anteriores. Confirme sua identidade para continuar.":
              "Você removerá a segunda etapa de verificação desta conta. Confirme que deseja reduzir esta proteção."}
          </DialogDescription>
          <form className="space-y-4" onSubmit={danger==="logout"?logoutAll:event=>{event.preventDefault();void manage("disable")}}>
            {danger==="logout" ? <>
              <PasswordField id="security-revoke-password" label="Senha atual" value={logoutPassword}
                onChange={setLogoutPassword} disabled={isBusy}/>
              {isMfaEnabled && <FactorField id="security-revoke-code" label="Código do autenticador ou recuperação"
                value={logoutCode} onChange={setLogoutCode} disabled={isBusy}/>}
            </> : <p className="text-[12px] text-[#708475]">
              Você já preencheu a senha e o código na seção de autenticação em duas etapas.
            </p>}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button type="button" size="sm" variant="outline" className="rounded-xl"
                disabled={isBusy} onClick={()=>{setDanger(null);setLogoutPassword("");setLogoutCode("")}}>Cancelar</Button>
              <Button type="submit" size="sm" variant="destructive" className="rounded-xl"
                disabled={isBusy || (danger==="logout" ? !logoutPassword||(isMfaEnabled&&!logoutCode) : !actionPassword||!actionCode)}>
                {danger==="logout"?"Encerrar todas":"Desativar agora"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  )
}
