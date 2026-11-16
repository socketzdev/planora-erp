import { lazy, Suspense, useCallback, useEffect, useState } from "react"
import { AlertCircle, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { LoginForm } from "@/components/login-form"
import { AuthApiError, authClient, type AuthUser } from "@/lib/auth-client"

const SuperadminDashboard = lazy(() =>
  import("@/components/superadmin/dashboard").then(module => ({ default: module.SuperadminDashboard }))
)

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [checking, setChecking] = useState(true)
  const [startupError, setStartupError] = useState("")
  const [checkRevision, setCheckRevision] = useState(0)
  const [logoutError, setLogoutError] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    setChecking(true)
    authClient.current()
      .then(result => {
        if (!live) return
        setUser(result.user)
        setStartupError("")
      })
      .catch(reason => {
        if (!live) return
        if (reason instanceof AuthApiError && reason.code === "UNAUTHENTICATED") {
          setUser(null)
          setStartupError("")
        } else {
          setStartupError(reason instanceof Error ? reason.message : "Não foi possível verificar sua sessão.")
        }
      })
      .finally(() => { if (live) setChecking(false) })
    return () => { live = false }
  }, [checkRevision])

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

  const sessionExpired = useCallback(() => {
    setUser(null)
    setLogoutError("")
  }, [])

  useEffect(() => {
    document.title = user?.role === "superadmin" ? "Superadmin | Planora" : "Entrar | Planora"
  }, [user])

  if (checking) {
    return <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground" role="status">Verificando sessão...</div>
  }

  if (startupError) {
    return (
      <main className="flex min-h-svh items-center justify-center p-6">
        <Card className="w-full max-w-sm">
          <CardHeader>
            <AlertCircle className="mb-2 size-6 text-amber-600" />
            <CardTitle>Não foi possível conectar ao Planora</CardTitle>
            <CardDescription>A API pode estar indisponível. Sua sessão não foi descartada automaticamente.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p role="alert" className="text-[12px] text-muted-foreground">{startupError}</p>
            <Button onClick={() => setCheckRevision(value => value + 1)} className="w-full">
              <RefreshCw className="size-4" /> Tentar novamente
            </Button>
          </CardContent>
        </Card>
      </main>
    )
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

  return (
    <Suspense fallback={<div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground" role="status">Carregando Superadmin...</div>}>
      <SuperadminDashboard user={user} onLogout={logout} onSessionExpired={sessionExpired}
        busy={busy} logoutError={logoutError} />
    </Suspense>
  )
}
