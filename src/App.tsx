import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { LoginForm } from "@/components/login-form"
import { SuperadminDashboard } from "@/components/superadmin/dashboard"
import { authClient, type AuthUser } from "@/lib/auth-client"

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [checking, setChecking] = useState(true)
  const [logoutError, setLogoutError] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    authClient.current()
      .then(result => { if (live) setUser(result.user) })
      .catch(() => { if (live) setUser(null) })
      .finally(() => { if (live) setChecking(false) })
    return () => { live = false }
  }, [])

  const logout = useCallback(async () => {
    setBusy(true)
    setLogoutError("")
    try {
      await authClient.logout()
      setUser(null)
    } catch (reason) {
      setLogoutError(reason instanceof Error ? reason.message : "Não foi possível sair.")
    } finally {
      setBusy(false)
    }
  }, [])
  const sessionExpired = useCallback(() => setUser(null), [])

  useEffect(() => {
    document.title = user?.role === "superadmin" ? "Superadmin | Planora" : "Entrar | Planora"
  }, [user])

  if (checking) {
    return <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground" role="status">Verificando sessão...</div>
  }
  if (!user) {
    return (
      <div className="flex min-h-svh w-full items-center justify-center p-6 md:p-10">
        <div className="w-full max-w-sm"><LoginForm onAuthenticated={setUser} /></div>
      </div>
    )
  }
  if (user.role !== "superadmin") {
    return (
      <div className="flex min-h-svh w-full items-center justify-center p-6">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Você entrou no Planora</CardTitle>
            <CardDescription>Esta conta ainda não possui acesso ao Superadmin. Entre em contato com o operador da plataforma.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="break-all text-sm text-muted-foreground">{user.email}</p>
            <Button variant="outline" disabled={busy} onClick={logout}>{busy ? "Saindo..." : "Sair da conta"}</Button>
            {logoutError && <p role="alert" className="text-sm text-destructive">{logoutError}</p>}
          </CardContent>
        </Card>
      </div>
    )
  }
  return <SuperadminDashboard user={user} onLogout={logout} onSessionExpired={sessionExpired} busy={busy} logoutError={logoutError} />
}
