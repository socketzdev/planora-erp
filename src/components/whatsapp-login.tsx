import { useEffect, useState, type FormEvent } from "react"
import { MessageCircle, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { authClient, AuthApiError, type AuthUser } from "@/lib/auth-client"

export function WhatsappLogin({ onAuthenticated }: { onAuthenticated: (user: AuthUser) => void }) {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [phone, setPhone] = useState("+55")
  const [code, setCode] = useState("")
  const [mfaCode, setMfaCode] = useState("")
  const [mfaRequired, setMfaRequired] = useState(false)
  const [requested, setRequested] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => {
    let active = true
    authClient.whatsappAvailability()
      .then(result => { if (active) setEnabled(result.enabled) })
      .catch(() => { if (active) setEnabled(false) })
    return () => { active = false }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !enabled) return
    setBusy(true)
    setError("")
    try {
      if (!requested) {
        await authClient.whatsappLoginStart(phone)
        setRequested(true)
      } else {
        const result = await authClient.whatsappLoginVerify(phone, code.trim(), mfaCode.trim() || undefined)
        onAuthenticated(result.user)
      }
    } catch (reason) {
      if (reason instanceof AuthApiError && reason.code === "MFA_REQUIRED") {
        setMfaRequired(true)
      } else {
        setError(reason instanceof Error ? reason.message : "Não foi possível entrar.")
      }
    } finally { setBusy(false) }
  }

  return <div className="space-y-4">
    <form onSubmit={submit} className="space-y-4">
      <label className="block space-y-2 text-sm font-medium">
        Número com DDD e código do país
        <Input type="tel" autoComplete="tel" value={phone}
          onChange={event => setPhone(event.target.value)}
          placeholder="+55 16 99999-9999" disabled={busy || requested} maxLength={40} required/>
      </label>
      {requested && <>
        <p role="status" className="text-xs text-muted-foreground">
          Se seu número já estiver vinculado, você receberá um código de seis dígitos no WhatsApp.
          Ele expira em cinco minutos.
        </p>
        <label className="block space-y-2 text-sm font-medium">
          Código recebido
          <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6}
            value={code} onChange={event => setCode(event.target.value)}
            placeholder="000000" disabled={busy} required />
        </label>
        {mfaRequired && <label className="block space-y-2 text-sm font-medium">
          Código do aplicativo autenticador ou recuperação
          <Input autoComplete="one-time-code" maxLength={32}
            value={mfaCode} onChange={event => setMfaCode(event.target.value)}
            disabled={busy} required />
        </label>}
      </>}
      <Button type="submit" className="w-full" disabled={busy || enabled !== true}>
        <MessageCircle className="size-4" />
        {busy ? "Aguarde..." : !requested ? "Receber código no WhatsApp" : "Verificar e entrar"}
      </Button>
      {requested && <Button type="button" variant="ghost" className="w-full"
        disabled={busy} onClick={() => { setRequested(false); setCode(""); setMfaCode(""); setMfaRequired(false) }}>
        <RefreshCw className="size-4" /> Solicitar outro código / mudar número
      </Button>}
    </form>
    {enabled === false && <p className="text-xs text-muted-foreground">
      A autenticação pelo WhatsApp ainda precisa das credenciais da API oficial da Meta.
      Enquanto isso, entre com e-mail e senha.
    </p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <p className="text-[11px] text-muted-foreground">O número deve ser vinculado primeiro na página Segurança, após entrar na conta.</p>
  </div>
}

