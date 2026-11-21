import { useEffect, useState, type FormEvent } from "react"
import { ArrowLeft, KeyRound, Loader2, ShieldCheck, UserPlus } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { LoginForm } from "@/components/login-form"
import { AuthApiError, authClient, teamClient, type AuthUser, type InvitePreview } from "@/lib/auth-client"
import { ROLE_LABELS } from "@/components/tenant/team-management"

type Props = {
  token: string
  user: AuthUser | null
  onAuthenticated: (user: AuthUser) => void
  onComplete: () => void
  onLogout: () => Promise<void>
}

export function AcceptInvite({ token, user, onAuthenticated, onComplete, onLogout }: Props) {
  const [details, setDetails] = useState<InvitePreview | null>(null)
  const [loading, setLoading] = useState(true)
  const [existingLogin, setExistingLogin] = useState(false)
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [otp, setOtp] = useState("")
  const [otpSent, setOtpSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    let active = true
    setLoading(true)
    setDetails(null)
    setPassword("")
    setConfirm("")
    setOtp("")
    setOtpSent(false)
    setError("")
    teamClient.preview(token)
      .then(result => { if (active) setDetails(result.invitation) })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Convite indisponível.") })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token])

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!details || busy) return
    if (password !== confirm) { setError("As senhas não coincidem."); return }
    setBusy(true)
    setError("")
    try {
      if (details.requiresWhatsappVerification && (!otpSent || !/^\d{6}$/.test(otp))) {
        setError("Confirme o código de seis dígitos enviado pelo WhatsApp.")
        setBusy(false)
        return
      }
      await teamClient.accept(token,password,details.requiresWhatsappVerification ? otp : undefined)
      const result = await authClient.login(details.email,password)
      setPassword("")
      setConfirm("")
      onAuthenticated(result.user)
      onComplete()
    } catch (reason) {
      if (reason instanceof AuthApiError && reason.code === "INVITE_LOGIN_REQUIRED") setExistingLogin(true)
      setError(reason instanceof Error ? reason.message : "Não foi possível aceitar o convite.")
    } finally { setBusy(false) }
  }

  async function requestOwnerCode() {
    if (busy) return
    setBusy(true)
    setError("")
    try {
      await teamClient.startOwnerOtp(token)
      setOtp("")
      setOtpSent(true)
    } catch (reason) {
      if (reason instanceof AuthApiError && reason.code === "INVITE_LOGIN_REQUIRED") {
        setExistingLogin(true)
      }
      setError(reason instanceof Error ? reason.message : "Não foi possível enviar o código.")
    } finally { setBusy(false) }
  }

  async function acceptExisting() {
    if (busy) return
    setBusy(true)
    setError("")
    try {
      await teamClient.accept(token)
      onComplete()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível aceitar o convite.")
    } finally { setBusy(false) }
  }

  return (
    <main data-planora-ios-invite="true" className="flex min-h-svh items-center justify-center bg-white px-4 py-10">
      <div className="w-full max-w-md space-y-4">
        <Button variant="ghost" size="sm" onClick={onComplete} className="text-muted-foreground">
          <ArrowLeft className="size-4" /> Voltar ao Planora
        </Button>
        <Card className="rounded-2xl border-border/80 bg-white shadow-sm">
          <CardHeader className="space-y-3">
            <div className="flex size-11 items-center justify-center rounded-xl bg-[#ebf8ed] text-[#16804f]"><ShieldCheck className="size-5" /></div>
            <div className="space-y-1">
              <h1 className="text-xl font-semibold tracking-tight">Convite para o Planora</h1>
              <CardDescription>Entre na conta convidada para acessar a empresa indicada. Este convite só pode ser usado uma vez.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {loading && <p role="status" className="text-sm text-muted-foreground">Verificando convite...</p>}
            {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-[12px] text-destructive">{error}</p>}
            {details && !loading && <>
              <div className="rounded-xl border border-[#dcebe0] bg-[#fbfdfb] p-4">
                <p className="text-[14px] font-semibold">{details.companyName}</p>
                <div className="mt-2 flex flex-wrap gap-2"><Badge variant="success">{ROLE_LABELS[details.role]}</Badge><Badge variant="outline">Válido por 48h desde o envio</Badge></div>
                <p className="mt-3 break-all text-[12px] text-muted-foreground">Convite destinado a <strong className="text-foreground">{details.email}</strong></p>
              </div>
              {user ? (
                <div className="space-y-3">
                  <p className="text-[12px] text-muted-foreground">Você está conectado como <strong>{user.email}</strong>. O convite só pode ser aceito pela conta convidada.</p>
                  <Button onClick={() => void acceptExisting()} disabled={busy || user.email.toLowerCase() !== details.email.toLowerCase()} className="w-full bg-[#177c51] hover:bg-[#12643f]">
                    {busy && <Loader2 className="size-4 animate-spin" />} Aceitar e entrar na empresa
                  </Button>
                  {user.email.toLowerCase() !== details.email.toLowerCase() && <Button variant="outline" className="w-full" onClick={() => void onLogout()}>Sair e entrar com outra conta</Button>}
                </div>
              ) : !details.selfRegistrationAllowed ? (
                <div className="space-y-3">
                  <p className="rounded-lg border border-[#dcebe0] bg-[#fbfdfb] p-3 text-[12px] text-muted-foreground">
                    Cadastro de novas contas por link desativado por segurança. Se você ainda não tem conta,
                    solicite ao administrador que crie e verifique sua conta antes de aceitar o convite.
                  </p>
                  <LoginForm onAuthenticated={onAuthenticated} />
                </div>
              ) : existingLogin ? (
                <div className="space-y-2">
                  <p className="text-[12px] text-muted-foreground">Se você já tem uma conta com esse e-mail, faça login para aceitar o convite.</p>
                  <LoginForm onAuthenticated={onAuthenticated} />
                  <Button variant="ghost" className="w-full" size="sm" onClick={() => setExistingLogin(false)}>Criar conta nova</Button>
                </div>
              ) : (
                <form className="space-y-3" onSubmit={register}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[13px] font-semibold">Criar sua conta</p>
                    <Button type="button" variant="link" size="sm" className="px-0 text-[#177c51]"
                      onClick={() => { setError(""); setExistingLogin(true) }}>
                      Já tenho conta
                    </Button>
                  </div>
                  <Input aria-label="E-mail do convite" value={details.email} readOnly className="bg-[#f8faf8]" />
                  <div className="relative"><KeyRound aria-hidden className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                    <Input aria-label="Nova senha" type="password" autoComplete="new-password" minLength={12} maxLength={128}
                      placeholder="Crie uma senha (mínimo 12 caracteres)" value={password} onChange={event => setPassword(event.target.value)}
                      className="pl-9" disabled={busy} required />
                  </div>
                  <Input aria-label="Confirmar senha" type="password" autoComplete="new-password" placeholder="Confirme a senha"
                    value={confirm} onChange={event => setConfirm(event.target.value)} disabled={busy} required />
                  {details.requiresWhatsappVerification && (
                    <div className="space-y-2 rounded-xl border border-[#dcebe0] bg-[#fbfdfb] p-3">
                      <p className="text-[12px] font-semibold">Verificação do responsável</p>
                      <p className="text-[11px] text-muted-foreground">
                        Enviaremos um código de seis dígitos para o WhatsApp informado pelo Superadmin.
                        O código expira em cinco minutos.
                      </p>
                      <Button type="button" variant="outline" size="sm" disabled={busy}
                        onClick={() => void requestOwnerCode()}>
                        {otpSent ? "Solicitar outro código" : "Enviar código pelo WhatsApp"}
                      </Button>
                      {otpSent && <p className="text-[11px] text-muted-foreground">
                        Se não chegou, você pode pedir outro após 60 segundos. O código anterior deixa de valer quando um novo for enviado.
                      </p>}
                      {otpSent && <Input aria-label="Código do WhatsApp" inputMode="numeric"
                        autoComplete="one-time-code" maxLength={6} required pattern="[0-9]{6}"
                        placeholder="Código de seis dígitos" value={otp}
                        onChange={event => setOtp(event.target.value.replace(/\D/g,""))} disabled={busy} />}
                    </div>
                  )}
                  <Button className="w-full bg-[#177c51] hover:bg-[#12643f]"
                    disabled={busy || !password || !confirm ||
                      (details.requiresWhatsappVerification && (!otpSent || otp.length !== 6))} type="submit">
                    {busy ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />}
                    Criar conta e aceitar convite
                  </Button>
                  <Button type="button" variant="ghost" size="sm" className="w-full" onClick={() => setExistingLogin(true)}>Já tenho uma conta</Button>
                </form>
              )}
            </>}
            {!details && !loading && <Button variant="outline" className="w-full" onClick={onComplete}>Voltar ao Planora</Button>}
          </CardContent>
        </Card>
        <p className="text-center text-[11px] text-muted-foreground">Não compartilhe o link do convite publicamente. Ele concede acesso à empresa indicada.</p>
      </div>
    </main>
  )
}
