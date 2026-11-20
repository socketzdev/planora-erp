import { useEffect, useState, type FormEvent } from "react"
import { MessageCircle, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { authClient, AuthApiError } from "@/lib/auth-client"

export function WhatsappSecurity({
  mfaEnabled, onAccessRevoked,
}: { mfaEnabled: boolean; onAccessRevoked: () => void }) {
  const [enabled, setEnabled] = useState(false)
  const [linked, setLinked] = useState<string | null>(null)
  const [phone, setPhone] = useState("+55")
  const [password, setPassword] = useState("")
  const [mfaCode, setMfaCode] = useState("")
  const [otp, setOtp] = useState("")
  const [pending, setPending] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  useEffect(() => {
    let live = true
    authClient.whatsappStatus().then(data => {
      if (!live) return
      setEnabled(data.enabled)
      setLinked(data.phone)
    }).catch(reason => {
      if (!live) return
      if (reason instanceof AuthApiError && reason.code === "UNAUTHENTICATED") onAccessRevoked()
      else setError("Não foi possível consultar o vínculo do WhatsApp.")
    })
    return () => { live = false }
  }, [onAccessRevoked])

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError(""); setNotice("")
    try {
      await authClient.whatsappLinkStart(phone, password, mfaEnabled ? mfaCode.trim() : undefined)
      setPending(true); setPassword(""); setMfaCode("")
      setNotice("Um código foi solicitado ao WhatsApp informado. Verifique a mensagem.")
    } catch (reason) {
      if (reason instanceof AuthApiError && reason.code === "UNAUTHENTICATED") onAccessRevoked()
      else setError(reason instanceof Error ? reason.message : "Falha ao solicitar código.")
    } finally { setBusy(false) }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError("")
    try {
      const data = await authClient.whatsappLinkVerify(phone, otp.trim())
      setLinked(data.phone); setPending(false); setOtp("")
      setNotice("WhatsApp vinculado. Agora você pode utilizá-lo para entrar.")
    } catch (reason) {
      if (reason instanceof AuthApiError && reason.code === "UNAUTHENTICATED") onAccessRevoked()
      else setError(reason instanceof Error ? reason.message : "Código inválido.")
    } finally { setBusy(false) }
  }

  async function unlink() {
    if (busy || !password) return
    setBusy(true); setError(""); setNotice("")
    try {
      await authClient.whatsappUnlink(password, mfaEnabled ? mfaCode.trim() : undefined)
      setLinked(null); setPassword(""); setMfaCode("")
      setNotice("Número desvinculado. O login WhatsApp foi desativado para sua conta.")
    } catch (reason) {
      if (reason instanceof AuthApiError && reason.code === "UNAUTHENTICATED") onAccessRevoked()
      else setError(reason instanceof Error ? reason.message : "Não foi possível desvincular.")
    } finally { setBusy(false) }
  }

  return <Card className="gap-0 overflow-hidden rounded-[22px] border-[#e5ebe7] bg-white py-0 shadow-none">
    <CardHeader className="border-b border-border/60 px-5 py-5 sm:px-6">
      <CardTitle role="heading" aria-level={2} className="flex items-center gap-2 text-base">
        <MessageCircle className="size-5 text-emerald-700" /> Login por WhatsApp
      </CardTitle>
      <CardDescription>
        Vincule seu número com um código real recebido no WhatsApp. O código expira em cinco minutos.
      </CardDescription>
    </CardHeader>
    <CardContent className="space-y-4 p-5 sm:p-6">
      {!enabled && <p className="text-xs text-muted-foreground">
        Recurso aguardando configuração das credenciais oficiais da Meta. O login por senha permanece disponível.
      </p>}
      {linked && <p className="flex items-center gap-2 text-sm">
        <ShieldCheck className="size-4 text-emerald-600" /> Número vinculado:
        <strong>{linked}</strong>
      </p>}
      {!pending && (enabled || linked) && <form onSubmit={start} className="space-y-3">
        <label className="block space-y-1 text-sm font-medium">
          {linked ? "Novo número (para substituir)" : "Seu número com DDD"}
          <Input type="tel" autoComplete="tel" placeholder="+55 16 99999-9999"
            value={phone} onChange={event => setPhone(event.target.value)} maxLength={40}
            disabled={!enabled || busy} required />
        </label>
        <label className="block space-y-1 text-sm font-medium">
          Senha atual
          <Input type="password" autoComplete="current-password"
            value={password} onChange={event => setPassword(event.target.value)}
            disabled={busy} required />
        </label>
        {mfaEnabled && <label className="block space-y-1 text-sm font-medium">
          Código do autenticador ou recuperação
          <Input autoComplete="one-time-code" maxLength={32}
            value={mfaCode} onChange={event => setMfaCode(event.target.value)}
            disabled={busy} required />
        </label>}
        <Button size="sm" type="submit" disabled={busy || !enabled || !password}>
          {linked ? "Trocar número" : "Vincular meu WhatsApp"}
        </Button>
        {linked && <Button size="sm" type="button" variant="outline"
          disabled={busy || !password || (mfaEnabled && !mfaCode)}
          onClick={() => void unlink()}>Desvincular WhatsApp</Button>}
      </form>}
      {pending && <form onSubmit={verify} className="space-y-3">
        <p className="text-xs text-muted-foreground">
          Confirme o código enviado para {phone}. Só então o número será vinculado à conta.
        </p>
        <label className="block space-y-1 text-sm font-medium">
          Código de seis dígitos
          <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6}
            value={otp} onChange={event => setOtp(event.target.value)} disabled={busy} required/>
        </label>
        <Button size="sm" type="submit" disabled={busy}>Confirmar vínculo</Button>
        <Button size="sm" variant="ghost" type="button" disabled={busy}
          onClick={() => { setPending(false); setOtp(""); setNotice("") }}>Cancelar</Button>
      </form>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
    </CardContent>
  </Card>
}

