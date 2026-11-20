import { useEffect, useState, type FormEvent } from "react"
import { CheckCircle2, MessageCircle, Phone, ShieldCheck, Smartphone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { authClient, AuthApiError } from "@/lib/auth-client"

export function WhatsappSecurity({
  mfaEnabled, onAccessRevoked, onStatusChanged,
}: { mfaEnabled: boolean; onAccessRevoked: () => void; onStatusChanged?: () => void }) {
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
      onStatusChanged?.()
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
      onStatusChanged?.()
    } catch (reason) {
      if (reason instanceof AuthApiError && reason.code === "UNAUTHENTICATED") onAccessRevoked()
      else setError(reason instanceof Error ? reason.message : "Não foi possível desvincular.")
    } finally { setBusy(false) }
  }

  return <Card className="gap-0 overflow-hidden rounded-[22px] border-[#e8ece9] bg-white py-0 shadow-[0_5px_24px_-18px_rgba(18,41,27,0.14)]">
    <CardHeader className="gap-1 border-b border-[#f0f2f0] px-5 py-5 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-[13px] border border-[#e6eee8] bg-[#f5faf6] text-[#28764c]">
            <MessageCircle className="size-[19px]" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-1">
            <CardTitle className="text-[15px] font-semibold tracking-[-0.015em] text-[#16231a]">Login por WhatsApp</CardTitle>
            <CardDescription className="max-w-lg text-[12px] leading-relaxed">
              Um segundo caminho de acesso com código oficial de uso único, enviado ao número que você verificar.
            </CardDescription>
          </div>
        </div>
        <Badge variant={linked ? "success" : "outline"}>{linked ? "Vinculado" : enabled ? "Disponível" : "Indisponível"}</Badge>
      </div>
    </CardHeader>
    <CardContent className="space-y-4 px-5 py-5 sm:px-6">
      {linked && <div className="flex items-center gap-3 rounded-[14px] border border-[#d9ebdc] bg-[#f7fbf8] p-3.5">
        <span className="flex size-9 items-center justify-center rounded-xl bg-white text-[#2d8a56]">
          <CheckCircle2 className="size-4" aria-hidden="true"/>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold text-[#2d6d49]">Número verificado e vinculado</p>
          <p className="mt-0.5 text-[12px] text-[#62836d]">{linked}</p>
        </div>
      </div>}
      {!enabled && <div className="flex items-start gap-3 rounded-[14px] border border-[#eef0e5] bg-[#fcfcf8] p-3.5">
        <Smartphone className="mt-0.5 size-4 shrink-0 text-[#9c9e65]" aria-hidden="true"/>
        <div>
          <p className="text-[12px] font-medium text-[#676d45]">Integração oficial ainda não configurada</p>
          <p className="mt-1 text-[11px] leading-relaxed text-[#919781]">
            Um administrador precisa configurar as credenciais da Meta Cloud API no servidor.
            O acesso por senha continua disponível e nenhum código será simulado.
          </p>
        </div>
      </div>}
      {!pending && (enabled || linked) && <div className="space-y-4">
        {enabled && <form onSubmit={start} className="space-y-3">
          <div className="max-w-md space-y-1.5">
            <label htmlFor="security-whatsapp-phone" className="text-[12px] font-medium text-[#29372e]">
              {linked ? "Número para substituir o atual" : "Seu número com DDD"}
            </label>
            <Input id="security-whatsapp-phone" type="tel" autoComplete="tel" placeholder="+55 16 99999-9999"
              value={phone} onChange={event => setPhone(event.target.value)} maxLength={40}
              disabled={busy} required className="h-10 rounded-[11px] border-[#e4e9e4] text-[13px]"/>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="security-whatsapp-password" className="text-[12px] font-medium text-[#29372e]">Senha atual</label>
              <Input id="security-whatsapp-password" type="password" autoComplete="current-password"
                value={password} onChange={event => setPassword(event.target.value)}
                disabled={busy} required className="h-10 rounded-[11px] border-[#e4e9e4]"/>
            </div>
            {mfaEnabled && <div className="space-y-1.5">
              <label htmlFor="security-whatsapp-mfa" className="text-[12px] font-medium text-[#29372e]">
                Código do autenticador ou recuperação
              </label>
              <Input id="security-whatsapp-mfa" autoComplete="one-time-code" maxLength={32}
                value={mfaCode} onChange={event => setMfaCode(event.target.value)}
                disabled={busy} required className="h-10 rounded-[11px] border-[#e4e9e4]"/>
            </div>}
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button size="sm" type="submit" disabled={busy || !password || (mfaEnabled && !mfaCode)}
              className="rounded-xl"><Phone className="size-3.5"/>{linked ? "Trocar número" : "Vincular WhatsApp"}</Button>
            {linked && <Button size="sm" type="button" variant="outline"
              disabled={busy || !password || (mfaEnabled && !mfaCode)}
              onClick={() => void unlink()} className="rounded-xl text-[#9b514b]">
                Desvincular WhatsApp
              </Button>}
          </div>
        </form>}
        {!enabled && linked && <div className="space-y-3 border-t border-[#edf0ed] pt-4">
          <p className="text-[12px] text-[#788679]">Mesmo sem um provedor ativo, você pode remover um número previamente vinculado.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 text-[12px] font-medium text-[#29372e]">
              Senha atual
              <Input type="password" autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)}
                disabled={busy} required className="h-10 rounded-[11px]"/>
            </label>
            {mfaEnabled && <label className="space-y-1.5 text-[12px] font-medium text-[#29372e]">
              Código do autenticador ou recuperação
              <Input autoComplete="one-time-code" maxLength={32} value={mfaCode} onChange={event=>setMfaCode(event.target.value)}
                disabled={busy} required className="h-10 rounded-[11px]"/>
            </label>}
          </div>
          <Button variant="outline" size="sm" type="button" className="rounded-xl"
            disabled={busy||!password||(mfaEnabled&&!mfaCode)} onClick={()=>void unlink()}>
            Desvincular WhatsApp
          </Button>
        </div>}
      </div>}
      {pending && <form onSubmit={verify} className="space-y-4">
        <div className="rounded-[14px] border border-[#dbeee1] bg-[#f8fcf9] p-3.5 text-[12px] leading-relaxed text-[#3b7654]">
          <ShieldCheck className="mr-2 inline size-4 align-text-bottom" aria-hidden="true"/>
          Um código de seis dígitos foi solicitado para <strong>{phone}</strong>. Ele expira em cinco minutos.
        </div>
        <div className="max-w-xs space-y-1.5">
          <label htmlFor="security-whatsapp-code" className="text-[12px] font-medium text-[#29372e]">Código de verificação</label>
          <Input id="security-whatsapp-code" inputMode="numeric" autoComplete="one-time-code"
            pattern="[0-9]{6}" maxLength={6} minLength={6}
            value={otp} onChange={event => setOtp(event.target.value)}
            disabled={busy} required className="h-10 rounded-[11px] border-[#e4e9e4]"/>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" type="submit" className="rounded-xl" disabled={busy || !/^\d{6}$/.test(otp.trim())}>Confirmar vínculo</Button>
          <Button size="sm" variant="outline" type="button" className="rounded-xl" disabled={busy}
            onClick={() => { setPending(false); setOtp(""); setNotice("") }}>Cancelar</Button>
        </div>
      </form>}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-[12px] text-red-700">{error}</p>}
      {notice && <p role="status" className="flex items-center gap-2 text-[12px] text-[#287e4d]">
        <CheckCircle2 className="size-4"/>{notice}</p>}
      <p className="border-t border-[#f0f2f0] pt-3 text-[11px] leading-relaxed text-[#99a59c]">
        O número precisa ser verificado por um código real. Vincular ou remover um telefone revoga as sessões antigas.
      </p>
    </CardContent>
  </Card>
}
