import { useEffect, useMemo, useState, type FormEvent } from "react"
import { ArrowUpRight, CheckCircle2, CircleAlert, Fingerprint, KeyRound, Loader2, LockKeyhole, LogOut, RefreshCw, ShieldCheck, ShieldOff, Smartphone } from "lucide-react"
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
    } catch (reason) { failed(reason) }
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
  const lowRecovery = mfaActive && status.remainingRecoveryCodes <= 2

  return (
    <section className="mx-auto max-w-[1180px] space-y-6 pb-10" aria-label="Segurança da conta">
      <div className="space-y-1">
        <h1 className="text-[24px] font-semibold tracking-tight">Segurança da conta</h1>
        <p className="text-sm text-muted-foreground">Proteja seu acesso com um autenticador e gerencie sua senha.</p>
      </div>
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

      <Card className="border-border/80 shadow-none">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="size-5 text-emerald-700" />Autenticação em duas etapas</CardTitle>
          <CardDescription>{mfaMandatory ? "Obrigatório para Superadmin em produção. Configure e guarde os códigos de recuperação." : "Opcional. Depois de ativada, a conta exigirá o código além da senha."}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {loading ? <p role="status" className="text-sm text-muted-foreground">Verificando autenticador...</p> : status?.mfaEnabled ? (
            <>
              <div className="flex items-center gap-2 text-sm text-emerald-800"><CheckCircle2 className="size-4" />Autenticador ativado</div>
              <p className="text-sm text-muted-foreground">Códigos de recuperação restantes: {status.remainingRecoveryCodes}</p>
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
                {!mfaMandatory && <Button type="button" variant="outline" disabled={busy || !actionPassword || !actionCode} onClick={() => void manage("disable")}>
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
      <WhatsappSecurity mfaEnabled={Boolean(status?.mfaEnabled)} onAccessRevoked={onAccessRevoked}/>
      <Card className="border-border/80 shadow-none">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><LockKeyhole className="size-5" />Alterar senha</CardTitle>
          <CardDescription>Ao alterar, todas as sessões serão encerradas. Use pelo menos 12 caracteres.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={changePassword} className="grid max-w-md gap-3">
            <label htmlFor="security-current-password" className="text-sm font-medium">Senha atual</label>
            <Input id="security-current-password" type="password" autoComplete="current-password" required value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)} disabled={busy} />
            <label htmlFor="security-new-password" className="text-sm font-medium">Nova senha</label>
            <Input id="security-new-password" type="password" autoComplete="new-password" required minLength={12} maxLength={128}
              value={newPassword} onChange={e => setNewPassword(e.target.value)} disabled={busy} />
            {status?.mfaEnabled && <>
              <label htmlFor="security-password-code" className="text-sm font-medium">Código do autenticador</label>
              <Input id="security-password-code" autoComplete="one-time-code" required value={passwordCode}
                onChange={e => setPasswordCode(e.target.value)} disabled={busy} maxLength={32} />
            </>}
            <Button type="submit" disabled={busy || loading} className="mt-2 self-start">Atualizar senha</Button>
          </form>
        </CardContent>
      </Card>
    </section>
  )
}
