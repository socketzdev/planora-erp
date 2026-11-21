import { useEffect, useMemo, useState, type FormEvent } from "react"
import { ArrowUpRight, ChevronRight, CheckCircle2, CircleAlert, Fingerprint, KeyRound, Loader2, LockKeyhole, LogOut, RefreshCw, ShieldCheck, ShieldOff, Smartphone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { AuthApiError, authClient } from "@/lib/auth-client"
import qrcode from "@/lib/qrcode.js"
import { WhatsappSecurity } from "@/components/superadmin/whatsapp-security"

type MfaStatus = { mfaEnabled: boolean; remainingRecoveryCodes: number }
type MfaEnrollment = { secret: string; otpauthUrl: string; expiresInSeconds: number }

function LocalQr({ value }: { value: string }) {
  const code = useMemo(() => {
    const qr = qrcode(0, "M")
    qr.addData(value, "Byte")
    qr.make()
    return qr
  }, [value])
  const count = code.getModuleCount()
  const dark: string[] = []
  for (let row = 0; row < count; row++) {
    for (let column = 0; column < count; column++) {
      if (code.isDark(row, column)) dark.push("M" + (column + 4) + " " + (row + 4) + "h1v1h-1z")
    }
  }
  return (
    <svg viewBox={"0 0 " + (count + 8) + " " + (count + 8)}
      role="img" aria-label="QR Code para configurar seu aplicativo autenticador"
      className="size-[210px] max-w-full rounded-xl border border-border bg-white p-2" shapeRendering="crispEdges">
      <rect width={count + 8} height={count + 8} fill="white" />
      <path d={dark.join(" ")} fill="#101a14" />
    </svg>
  )
}

function message(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível completar a operação."
}

export function SecurityPage({ onAccessRevoked, refreshKey, mfaMandatory = false, onMfaEnabled }: {
  onAccessRevoked: () => void; refreshKey: number; mfaMandatory?: boolean; onMfaEnabled?: () => void
}) {
  const [status, setStatus] = useState<MfaStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [enrollment, setEnrollment] = useState<MfaEnrollment | null>(null)
  const [enrollPassword, setEnrollPassword] = useState("")
  const [enrollCode, setEnrollCode] = useState("")
  const [actionPassword, setActionPassword] = useState("")
  const [actionCode, setActionCode] = useState("")
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
  const [newPassword, setNewPassword] = useState("")
  const [currentPassword, setCurrentPassword] = useState("")
  const [passwordCode, setPasswordCode] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [logoutOpen, setLogoutOpen] = useState(false)
  const [logoutPassword, setLogoutPassword] = useState("")
  const [logoutCode, setLogoutCode] = useState("")
  const [disableOpen, setDisableOpen] = useState(false)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let live = true
    setLoading(true)
    setStatus(null)
    setError("")
    authClient.mfaStatus().then(result => {
      if (live) setStatus(result)
    }).catch(reason => {
      if (!live) return
      if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN"].includes(reason.code)) onAccessRevoked()
      else setError(message(reason))
    }).finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [onAccessRevoked, refreshKey, revision])

  function failed(reason: unknown) {
    if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN"].includes(reason.code)) {
      onAccessRevoked()
      return
    }
    setError(message(reason))
  }

  async function begin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError(""); setNotice("")
    try {
      const result = await authClient.mfaStart(enrollPassword)
      setEnrollment(result)
      setEnrollPassword("")
    } catch (reason) { failed(reason) }
    finally { setBusy(false) }
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !enrollment) return
    setBusy(true); setError("")
    try {
      const result = await authClient.mfaConfirm(enrollCode.trim())
      setRecoveryCodes(result.recoveryCodes)
      setStatus({ mfaEnabled: true, remainingRecoveryCodes: result.recoveryCodes.length })
      setEnrollment(null); setEnrollCode("")
      setNotice("Autenticador ativado. Guarde seus códigos de recuperação agora.")
      onMfaEnabled?.()
    } catch (reason) { failed(reason) }
    finally { setBusy(false) }
  }

  async function manage(action: "rotate" | "disable") {
    if (busy || !actionPassword || !actionCode) return
    setBusy(true); setError(""); setNotice("")
    try {
      if (action === "rotate") {
        const result = await authClient.mfaRotate(actionPassword, actionCode.trim())
        setRecoveryCodes(result.recoveryCodes)
        setStatus({ mfaEnabled: true, remainingRecoveryCodes: result.recoveryCodes.length })
        setNotice("Novos códigos gerados. Os anteriores não funcionam mais.")
      } else {
        await authClient.mfaDisable(actionPassword, actionCode.trim())
        setStatus({ mfaEnabled: false, remainingRecoveryCodes: 0 })
        setRecoveryCodes([])
        setDisableOpen(false)
        setNotice("Autenticador desativado. Você continua conectado nesta sessão.")
      }
    } catch (reason) { failed(reason); if (action === "disable") setDisableOpen(false) }
    finally { setActionPassword(""); setActionCode(""); setBusy(false) }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || loading || !status) return
    if (newPassword !== confirmPassword) { setError("As novas senhas não coincidem."); return }
    if (newPassword === currentPassword) { setError("Escolha uma senha diferente da atual."); return }
    setBusy(true); setError(""); setNotice("")
    try {
      await authClient.changePassword(currentPassword, newPassword, passwordCode.trim())
      setNotice("Senha atualizada. Por segurança, faça login novamente.")
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); setPasswordCode("")
      onAccessRevoked()
    } catch (reason) { failed(reason) }
    finally { setBusy(false) }
  }

  async function logoutEverywhere(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !status || !logoutPassword || (status.mfaEnabled && !logoutCode)) return
    setBusy(true)
    setError("")
    try {
      await authClient.logoutAll(logoutPassword, status.mfaEnabled ? logoutCode.trim() : undefined)
      setLogoutPassword("")
      setLogoutCode("")
      setLogoutOpen(false)
      onAccessRevoked()
    } catch (reason) { failed(reason) }
    finally { setBusy(false) }
  }
  const mfaActive = status?.mfaEnabled === true
  const lowRecovery = mfaActive && (status?.remainingRecoveryCodes ?? 0) <= 2

  return (
    <section className="space-y-4 pb-8" aria-label="Segurança da conta" data-planora-ios-page="security">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Segurança da conta</h1>
          <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted-foreground">
            Gerencie acesso, recuperação e sessões administrativas.
          </p>
        </div>
        <Button variant="outline" size="sm" disabled={loading || busy} onClick={() => {
          // Refresh account state without discarding one-time recovery codes or QR enrollment.
          setRevision(value => value + 1)
        }}><RefreshCw className="size-3.5" /> Atualizar estado</Button>
      </header>

      <div className="overflow-hidden rounded-xl border border-[#e4eee6] bg-gradient-to-r from-[#f3faf5] via-white to-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[#dceadf] bg-white text-[#207e4d]">
              <Fingerprint className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-1">
              <p className="text-[11px] font-medium text-[#278257]">CENTRAL DE PROTEÇÃO</p>
              <h2 className="text-[15px] font-semibold tracking-tight">
                {loading ? "Verificando proteção..." : !status ? "Status indisponível" : mfaActive ? "Autenticador configurado" : "Configure a autenticação adicional"}
              </h2>
              <p className="max-w-xl text-[12px] leading-relaxed text-muted-foreground">
                {mfaActive ? "O aplicativo autenticador acrescenta uma confirmação aos acessos. Guarde seus códigos de recuperação." :
                  "Ative um segundo fator para proteger o acesso à administração."}
              </p>
            </div>
          </div>
          {status && !loading ? <Badge variant="outline" className={mfaActive
            ? "gap-1.5 border-[#cfe6d5] bg-white text-[#16663e]"
            : "gap-1.5 border-amber-200 bg-white text-amber-800"}>
            {mfaActive ? <CheckCircle2 className="size-3.5" /> : <CircleAlert className="size-3.5" />}
            {mfaActive ? "Verificação ativa" : "Configuração pendente"}
          </Badge> : <Badge variant="outline">Não verificado</Badge>}
        </div>
      </div>

      <Card className="gap-0 overflow-hidden rounded-xl border-border/80 bg-white py-0 shadow-none">
        <CardContent className="grid grid-cols-1 divide-y divide-border/60 p-0 sm:grid-cols-3 sm:divide-x sm:divide-y-0" aria-label="Resumo da segurança">
          <div className="space-y-1.5 px-5 py-4">
            <p className="flex items-center justify-between text-[11px] text-muted-foreground"><span>Autenticador</span><ShieldCheck className="size-4" aria-hidden="true" /></p>
            <p className="text-[13px] font-semibold">{!status ? "Não verificado" : mfaActive ? "Ativado" : "Desativado"}</p>
            <p className="text-[11px] text-muted-foreground">Aplicativo TOTP</p>
          </div>
          <div className="space-y-1.5 px-5 py-4">
            <p className="flex items-center justify-between text-[11px] text-muted-foreground"><span>Recuperação</span><KeyRound className="size-4" aria-hidden="true" /></p>
            <p className="text-[13px] font-semibold tabular-nums">{!status ? "Não verificada" : !mfaActive ? "Não configurada" : String(status.remainingRecoveryCodes) + " códigos"}</p>
            <p className="text-[11px] text-muted-foreground">{lowRecovery ? "Recomendado renovar" : "Uso único por código"}</p>
          </div>
          <div className="space-y-1.5 px-5 py-4">
            <p className="flex items-center justify-between text-[11px] text-muted-foreground"><span>Sessões</span><LogOut className="size-4" aria-hidden="true" /></p>
            <p className="text-[13px] font-semibold">Revogação disponível</p>
            <p className="text-[11px] text-muted-foreground">Todos os dispositivos</p>
          </div>
        </CardContent>
      </Card>

      <nav aria-label="Navegação das configurações de segurança" className="hidden flex-wrap gap-2 md:flex">
        {[
          ["#security-mfa", "Autenticador"],
          ["#security-whatsapp", "WhatsApp"],
          ["#security-password", "Senha"],
          ["#security-sessions", "Sessões"],
        ].map(([href, title]) => <a key={href} href={href}
          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border/80 bg-white px-3 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#278257]">{title}<ArrowUpRight className="size-3" aria-hidden="true" /></a>)}
      </nav>
      <nav data-planora-ios-settings-nav="true" aria-label="Navegação das configurações de segurança" className="flex flex-wrap gap-2 md:hidden">
        {([
          ["#security-mfa", "Autenticador", ShieldCheck],
          ["#security-whatsapp", "WhatsApp", Smartphone],
          ["#security-password", "Senha", LockKeyhole],
          ["#security-sessions", "Sessões", LogOut],
        ] as const).map(([href, title, Icon]) => <a key={href} href={href}
          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border/80 bg-white px-3 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#278257]">
          <span data-ios-settings-icon="true" className="hidden shrink-0 items-center justify-center rounded-[9px] text-white max-md:inline-flex max-md:size-8">
            <Icon className="size-[17px]" aria-hidden="true" />
          </span>
          <span className="max-md:min-w-0 max-md:flex-1">{title}</span>
          <ArrowUpRight className="size-3 max-md:hidden" aria-hidden="true" />
          <ChevronRight className="hidden size-[17px] text-[#b1b1b6] max-md:block" aria-hidden="true" />
        </a>)}
      </nav>
      {error && <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

      {recoveryCodes.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base"><KeyRound className="size-4" />Códigos de recuperação</CardTitle>
            <CardDescription>Salve estes códigos em local seguro. Eles só aparecem nesta tela e cada um pode ser usado uma única vez.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 gap-2 rounded-xl border border-amber-200 bg-white p-4 font-mono text-sm sm:grid-cols-2">
              {recoveryCodes.map((code, index) => <code key={index} className="select-text">{code}</code>)}
            </div>
            <Button type="button" onClick={() => setRecoveryCodes([])}>Já guardei os códigos</Button>
          </CardContent>
        </Card>
      )}

      <Card id="security-mfa" className="scroll-mt-4 gap-0 overflow-hidden rounded-xl border-border/80 bg-white py-0 shadow-none">
        <CardHeader className="border-b border-border/60 px-5 py-4 sm:px-6">
          <CardTitle role="heading" aria-level={2} className="flex items-center gap-2 text-base"><ShieldCheck className="size-5 text-emerald-700" />Autenticação em duas etapas</CardTitle>
          <CardDescription>{mfaMandatory ? "Obrigatório para Superadmin em produção. Configure e guarde os códigos de recuperação." : "Opcional. Depois de ativada, a conta exigirá o código além da senha."}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {loading ? <div role="status" aria-label="Verificando autenticador" className="flex flex-col gap-3"><Skeleton className="h-4 w-40" /><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-36" /></div> : !status ? (
            <div className="flex flex-col items-start gap-3">
              <p className="text-sm text-muted-foreground">Não foi possível confirmar o autenticador. Nenhuma alteração pode ser feita até a consulta funcionar.</p>
              <Button size="sm" variant="outline" onClick={() => setRevision(value => value + 1)}><RefreshCw className="size-4" /> Tentar novamente</Button>
            </div>
          ) : status.mfaEnabled ? (
            <>
              <div className="flex items-center gap-2 text-sm text-emerald-800"><CheckCircle2 className="size-4" />Autenticador ativado</div>
              <p className="text-sm text-muted-foreground">Códigos de recuperação restantes: <strong className={lowRecovery ? "text-amber-700" : "text-foreground"}>{status.remainingRecoveryCodes}</strong>. {lowRecovery && "Recomendamos gerar novos códigos."}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="mfa-action-password" className="text-sm font-medium">Senha atual</label>
                  <Input id="mfa-action-password" type="password" autoComplete="current-password"
                    value={actionPassword} onChange={e => setActionPassword(e.target.value)} disabled={busy} />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="mfa-action-code" className="text-sm font-medium">Código do autenticador ou recuperação</label>
                  <Input id="mfa-action-code" autoComplete="one-time-code" value={actionCode}
                    onChange={e => setActionCode(e.target.value)} disabled={busy} maxLength={32} />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={busy || !actionPassword || !actionCode} onClick={() => void manage("rotate")}>
                  <RefreshCw className="size-4" />Gerar novos códigos
                </Button>
                {!mfaMandatory && <Button type="button" variant="outline" disabled={busy || !actionPassword || !actionCode} onClick={() => setDisableOpen(true)}>
                  <ShieldOff className="size-4" />Desativar autenticador
                </Button>}
              </div>
            </>
          ) : enrollment ? (
            <>
              <p className="text-sm">1. Escaneie este QR Code no Google Authenticator, Microsoft Authenticator ou outro aplicativo TOTP.</p>
              <LocalQr value={enrollment.otpauthUrl} />
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Se não conseguir escanear, use esta chave manualmente:</p>
                <code className="block break-all rounded-lg bg-muted p-3 text-sm">{enrollment.secret}</code>
              </div>
              <form onSubmit={confirm} className="flex max-w-md flex-col gap-3">
                <label htmlFor="mfa-confirm-code" className="text-sm font-medium">2. Confirme o código de 6 dígitos</label>
                <Input id="mfa-confirm-code" inputMode="numeric" autoComplete="one-time-code" minLength={6} maxLength={6}
                  value={enrollCode} onChange={e => setEnrollCode(e.target.value)} disabled={busy} required />
                <div className="flex gap-2">
                  <Button type="submit" disabled={busy}>Ativar autenticador</Button>
                  <Button type="button" variant="outline" disabled={busy} onClick={() => { setEnrollment(null); setEnrollCode("") }}>Cancelar</Button>
                </div>
                <p className="text-xs text-muted-foreground">Este QR Code é gerado somente no seu navegador. O segredo não é enviado a serviços de imagens.</p>
              </form>
            </>
          ) : (
            <form onSubmit={begin} className="flex max-w-md flex-col gap-3">
              <label htmlFor="mfa-enroll-password" className="text-sm font-medium">Confirme sua senha para começar</label>
              <Input id="mfa-enroll-password" type="password" autoComplete="current-password"
                value={enrollPassword} onChange={e => setEnrollPassword(e.target.value)} disabled={busy} required />
              <Button type="submit" disabled={busy || loading} className="self-start">Configurar autenticador</Button>
            </form>
          )}
        </CardContent>
      </Card>
      <div id="security-whatsapp" className="scroll-mt-6">
        {status ? <WhatsappSecurity mfaEnabled={mfaActive} onAccessRevoked={onAccessRevoked}/> :
          <Card className="gap-0 rounded-xl border-border/80 bg-white py-0 shadow-none">
            <CardHeader className="p-5">
              <CardTitle role="heading" aria-level={2} className="flex items-center gap-2 text-base"><Smartphone className="size-5" />Login por WhatsApp</CardTitle>
              <CardDescription>Aguarde a verificação de segurança antes de alterar seu número de acesso.</CardDescription>
            </CardHeader>
            {loading && <CardContent className="pb-5"><Skeleton className="h-9 w-full" /></CardContent>}
          </Card>}
      </div>
      <Card id="security-password" className="scroll-mt-4 gap-0 overflow-hidden rounded-xl border-border/80 bg-white py-0 shadow-none">
        <CardHeader className="border-b border-border/60 px-5 py-4 sm:px-6">
          <CardTitle role="heading" aria-level={2} className="flex items-center gap-2 text-base"><LockKeyhole className="size-5" />Alterar senha</CardTitle>
          <CardDescription>Ao alterar, todas as sessões serão encerradas. Use pelo menos 12 caracteres.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={changePassword} className="grid max-w-md gap-3">
            <label htmlFor="security-current-password" className="text-sm font-medium">Senha atual</label>
            <Input id="security-current-password" type="password" autoComplete="current-password" required value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)} disabled={busy || loading || !status} />
            <label htmlFor="security-new-password" className="text-sm font-medium">Nova senha</label>
            <Input id="security-new-password" type="password" autoComplete="new-password" required minLength={12} maxLength={128}
              value={newPassword} onChange={e => setNewPassword(e.target.value)} disabled={busy || loading || !status} />
            <label htmlFor="security-confirm-password" className="text-sm font-medium">Confirme a nova senha</label>
            <Input id="security-confirm-password" type="password" autoComplete="new-password" required minLength={12} maxLength={128}
              value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)}
              aria-invalid={confirmPassword.length > 0 && newPassword !== confirmPassword} disabled={busy || loading || !status} />
            {confirmPassword && confirmPassword !== newPassword && <p role="status" className="text-xs text-amber-700">As senhas não coincidem.</p>}
            {mfaActive && <>
              <label htmlFor="security-password-code" className="text-sm font-medium">Código do autenticador ou recuperação</label>
              <Input id="security-password-code" autoComplete="one-time-code" required value={passwordCode}
                onChange={e => setPasswordCode(e.target.value)} disabled={busy} maxLength={32} />
            </>}
            <Button type="submit" disabled={busy || loading || !status || !currentPassword || newPassword.length < 12 || confirmPassword !== newPassword || (mfaActive && !passwordCode)} className="mt-2 self-start">{busy && <Loader2 className="size-4 animate-spin" />} Atualizar senha</Button>
          </form>
        </CardContent>
      </Card>
      <Card id="security-sessions" className="scroll-mt-4 gap-0 overflow-hidden rounded-xl border-border/80 bg-white py-0 shadow-none">
        <CardHeader className="border-b border-border/60 px-5 py-4 sm:px-6">
          <CardTitle role="heading" aria-level={2} className="flex items-center gap-2 text-base"><Smartphone className="size-5" />Sessões e dispositivos</CardTitle>
          <CardDescription>Encerre todas as sessões da conta após confirmar sua identidade.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-4 p-5 sm:p-6">
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">Esta ação revoga todas as conexões, inclusive a atual. Para proprietários da plataforma, também cancela convites administrativos pendentes emitidos pela conta.</p>
          <Button variant="outline" disabled={busy || loading || !status} onClick={() => { setError(""); setLogoutOpen(true) }}><LogOut className="size-4" /> Encerrar todas as sessões</Button>
          <p className="text-xs text-muted-foreground">Não há listagem individual de dispositivos nesta versão. A revogação é global.</p>
        </CardContent>
      </Card>
      <Dialog open={disableOpen} onOpenChange={open => { if (!busy) setDisableOpen(open) }}>
        <DialogContent>
          <DialogTitle>Desativar o autenticador?</DialogTitle>
          <DialogDescription>O segundo fator deixará de ser solicitado no login e os códigos de recuperação serão invalidados.</DialogDescription>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setDisableOpen(false)}>Cancelar</Button>
            <Button variant="destructive" disabled={busy || !actionPassword || !actionCode} onClick={() => void manage("disable")}>{busy && <Loader2 className="size-4 animate-spin" />} Confirmar desativação</Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={logoutOpen} onOpenChange={open => {
        if (busy) return
        setLogoutOpen(open)
        if (!open) { setLogoutPassword(""); setLogoutCode("") }
      }}>
        <DialogContent>
          <DialogTitle>Encerrar todas as sessões?</DialogTitle>
          <DialogDescription>Todos os dispositivos precisarão entrar novamente. Confirme sua identidade para continuar.</DialogDescription>
          {error && <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
          <form onSubmit={logoutEverywhere} className="flex flex-col gap-4">
            <label htmlFor="security-logout-password" className="text-sm font-medium">Senha atual</label>
            <Input id="security-logout-password" type="password" autoComplete="current-password" required value={logoutPassword} onChange={event => setLogoutPassword(event.target.value)} disabled={busy} />
            {mfaActive && <>
              <label htmlFor="security-logout-code" className="text-sm font-medium">Código do autenticador ou recuperação</label>
              <Input id="security-logout-code" autoComplete="one-time-code" maxLength={32} required value={logoutCode} onChange={event => setLogoutCode(event.target.value)} disabled={busy} />
            </>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" disabled={busy} onClick={() => setLogoutOpen(false)}>Cancelar</Button>
              <Button type="submit" variant="destructive" disabled={busy || !logoutPassword || (mfaActive && !logoutCode)}>{busy && <Loader2 className="size-4 animate-spin" />} Encerrar todas</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  )
}
