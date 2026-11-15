import { useEffect, useRef, useState, type ComponentProps, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { AuthApiError, authClient, type AuthUser } from "@/lib/auth-client"
import { cn } from "@/lib/utils"

export function LoginForm({
  className,
  ...props
}: ComponentProps<"div">) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [checking, setChecking] = useState(true)
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState<"password" | "mfa">("password")
  const [error, setError] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [code, setCode] = useState("")
  const passwordRef = useRef("")

  useEffect(() => {
    let alive = true
    authClient.current()
      .then(({ user: authenticatedUser }) => { if (alive) setUser(authenticatedUser) })
      .catch(() => { /* No session or API offline: show the login form. */ })
      .finally(() => { if (alive) setChecking(false) })
    return () => { alive = false }
  }, [])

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
      setUser(result.user)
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

  async function logout() {
    setBusy(true)
    setError("")
    try {
      await authClient.logout()
      setUser(null)
      setEmail("")
      setPassword("")
      setCode("")
      passwordRef.current = ""
      setStep("password")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível sair.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={cn("flex flex-col gap-6", className)} {...props}>
      <Card>
        <CardHeader>
          <CardTitle>{user ? "Sessão iniciada" : step === "mfa" ? "Verifique sua identidade" : "Entrar no Planora"}</CardTitle>
          <CardDescription>
            {user
              ? `Conectado como ${user.email}.`
              : step === "mfa"
                ? "Digite o código do autenticador ou um código de recuperação."
                : "Digite seu e-mail e senha para acessar sua conta."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {user ? (
            <FieldGroup>
              <Field>
                <Button className="w-full" type="button" variant="outline" disabled={busy} onClick={logout}>
                  {busy ? "Saindo..." : "Sair"}
                </Button>
              </Field>
            </FieldGroup>
          ) : (
            <form onSubmit={submit}>
              <FieldGroup>
                {step === "password" ? (
                  <>
                    <Field>
                      <FieldLabel htmlFor="email">E-mail</FieldLabel>
                      <Input
                        id="email"
                        name="email"
                        type="email"
                        autoComplete="username"
                        placeholder="voce@empresa.com"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        required
                        maxLength={254}
                        disabled={busy || checking}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="password">Senha</FieldLabel>
                      <Input
                        id="password"
                        name="password"
                        type="password"
                        autoComplete="current-password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        required
                        disabled={busy || checking}
                      />
                    </Field>
                  </>
                ) : (
                  <Field>
                    <FieldLabel htmlFor="totp-code">Código de verificação</FieldLabel>
                    <Input
                      id="totp-code"
                      name="code"
                      type="text"
                      autoComplete="one-time-code"
                      inputMode="text"
                      placeholder="000000 ou código de recuperação"
                      value={code}
                      onChange={(event) => setCode(event.target.value)}
                      maxLength={32}
                      required
                      autoFocus
                      disabled={busy}
                    />
                  </Field>
                )}
                <Field>
                  <Button type="submit" className="w-full" disabled={busy || checking}>
                    {busy ? "Aguarde..." : checking ? "Verificando..." : step === "mfa" ? "Verificar" : "Entrar"}
                  </Button>
                  {step === "mfa" && (
                    <Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={() => {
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
            </form>
          )}
          {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
        </CardContent>
      </Card>
    </div>
  )
}
