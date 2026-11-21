import { useRef, useState, type ComponentProps, type FormEvent } from "react"
import { Leaf } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { AuthApiError, authClient, type AuthUser } from "@/lib/auth-client"
import { cn } from "@/lib/utils"
import { WhatsappLogin } from "@/components/whatsapp-login"

export function LoginForm({
  className,
  onAuthenticated,
  ...props
}: ComponentProps<"div"> & { onAuthenticated: (user: AuthUser) => void }) {
  const [mode, setMode] = useState<"email" | "whatsapp">("email")
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState<"password" | "mfa">("password")
  const [error, setError] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [code, setCode] = useState("")
  const passwordRef = useRef("")

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError("")
    setBusy(true)
    const currentPassword = step === "password" ? password : passwordRef.current
    try {
      const result = await authClient.login(email.trim(), currentPassword, step === "mfa" ? code.trim() : undefined)
      passwordRef.current = ""
      setPassword("")
      setCode("")
      setStep("password")
      onAuthenticated(result.user)
    } catch (reason) {
      if (reason instanceof AuthApiError && reason.code === "MFA_REQUIRED") {
        passwordRef.current = currentPassword
        setPassword("")
        setStep("mfa")
      } else {
        setError(reason instanceof Error ? reason.message : "Não foi possível entrar.")
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div data-planora-ios-login="true" className={cn("flex flex-col gap-6", className)} {...props}>
      <Card>
        <CardHeader>
          <span data-planora-ios-login-brand className="hidden" aria-hidden="true">
            <Leaf />
          </span>
          <CardTitle><h1 className="text-lg">{step === "mfa" ? "Verifique sua identidade" : mode === "whatsapp" ? "Entrar com WhatsApp" : "Entrar no Planora"}</h1></CardTitle>
          <CardDescription>
            {mode === "whatsapp" ? "Receba um código no número previamente vinculado à sua conta." : step === "mfa"
              ? "Digite o código do autenticador ou um código de recuperação."
              : "Digite seu e-mail e senha para acessar sua conta."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {step !== "mfa" && <div data-planora-login-methods role="group" aria-label="Forma de entrar" className="mb-5 grid grid-cols-2 gap-2">
            <Button type="button" size="sm" variant={mode === "email" ? "default" : "outline"} disabled={busy}
              onClick={() => { setMode("email"); setError("") }}>E-mail e senha</Button>
            <Button type="button" size="sm" variant={mode === "whatsapp" ? "default" : "outline"} disabled={busy}
              onClick={() => { setMode("whatsapp"); setError("") }}>WhatsApp</Button>
          </div>}
          {mode === "whatsapp" && step !== "mfa" ? <WhatsappLogin onAuthenticated={onAuthenticated} /> : <form onSubmit={submit}>
            <FieldGroup>
              {step === "password" ? (
                <>
                  <Field>
                    <FieldLabel htmlFor="email">E-mail</FieldLabel>
                    <Input id="email" name="email" type="email" autoComplete="username"
                      placeholder="voce@empresa.com" value={email}
                      onChange={event => setEmail(event.target.value)} required
                      maxLength={254} disabled={busy} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="password">Senha</FieldLabel>
                    <Input id="password" name="password" type="password"
                      autoComplete="current-password" value={password}
                      onChange={event => setPassword(event.target.value)} required disabled={busy} />
                  </Field>
                </>
              ) : (
                <Field>
                  <FieldLabel htmlFor="totp-code">Código de verificação</FieldLabel>
                  <Input id="totp-code" name="code" autoComplete="one-time-code"
                    placeholder="000000 ou código de recuperação" value={code}
                    onChange={event => setCode(event.target.value)} maxLength={32}
                    required autoFocus disabled={busy} />
                </Field>
              )}
              <Field>
                <Button type="submit" className="w-full" disabled={busy}>
                  {busy ? "Aguarde..." : step === "mfa" ? "Verificar" : "Entrar"}
                </Button>
                {step === "mfa" && (
                  <Button type="button" variant="ghost" className="w-full" disabled={busy}
                    onClick={() => {
                      passwordRef.current = ""
                      setCode("")
                      setStep("password")
                      setError("")
                    }}>
                    Voltar
                  </Button>
                )}
              </Field>
            </FieldGroup>
          </form>}
          {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
        </CardContent>
      </Card>
    </div>
  )
}
