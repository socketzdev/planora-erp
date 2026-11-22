import { lazy, Suspense, useCallback, useEffect, useState } from "react"
import { AlertCircle, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { LoginForm } from "@/components/login-form"
import { AuthApiError, authClient, type AuthUser } from "@/lib/auth-client"
import { clearFoodWaiterScope, recoverFoodWaiterScope, type OfflineScope } from "@/lib/food/offline"

const SecurityPage = lazy(() => import("@/components/superadmin/security-page").then(m => ({ default: m.SecurityPage })))
const AcceptInvite = lazy(() => import("@/components/tenant/accept-invite").then(module => ({ default: module.AcceptInvite })))
const AcceptPlatformInvitation = lazy(() => import("@/components/superadmin/accept-platform-invitation").then(module => ({ default: module.AcceptPlatformInvitation })))
const TenantWorkspace = lazy(() => import("@/components/tenant/tenant-workspace").then(module => ({ default: module.TenantWorkspace })))
const OfflineWaiterPanel = lazy(() => import("@/components/food/waiter-panel").then(module => ({ default: module.FoodWaiterPanel })))

const SuperadminDashboard = lazy(() =>
  import("@/components/superadmin/dashboard").then(module => ({ default: module.SuperadminDashboard }))
)

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [offlineScope, setOfflineScope] = useState<OfflineScope | null>(null)
  const [invitationToken, setInvitationToken] = useState(() => /^#invite=([A-Za-z0-9_-]{43})$/.exec(window.location.hash)?.[1] ?? null)
  const [platformInvitationToken, setPlatformInvitationToken] = useState(() => /^#platform-invite=([A-Za-z0-9_-]{43})$/.exec(window.location.hash)?.[1] ?? null)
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
        if (recoverFoodWaiterScope()?.userId !== result.user.id) clearFoodWaiterScope()
        setUser(result.user)
        setOfflineScope(null)
        setStartupError("")
      })
      .catch(reason => {
        if (!live) return
        if (reason instanceof AuthApiError && reason.code === "UNAUTHENTICATED") {
          clearFoodWaiterScope()
          setUser(null)
          setStartupError("")
        } else if (reason instanceof AuthApiError && reason.code === "NETWORK" && !navigator.onLine) {
          const scope = recoverFoodWaiterScope()
          if (scope) {setOfflineScope(scope);setStartupError("")}
          else setStartupError(reason.message)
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
      clearFoodWaiterScope()
    } catch (reason) {
      setLogoutError(reason instanceof Error ? reason.message : "Não foi possível sair.")
    } finally {
      setBusy(false)
    }
  }, [])

  const authenticated = useCallback((account: AuthUser) => {
    if (recoverFoodWaiterScope()?.userId !== account.id) clearFoodWaiterScope()
    setUser(account)
  }, [])

  const sessionExpired = useCallback(() => {
    clearFoodWaiterScope()
    setUser(null)
    setLogoutError("")
  }, [])

  useEffect(() => {
    const onHashChange = () => {
      setInvitationToken(/^#invite=([A-Za-z0-9_-]{43})$/.exec(window.location.hash)?.[1] ?? null)
      setPlatformInvitationToken(/^#platform-invite=([A-Za-z0-9_-]{43})$/.exec(window.location.hash)?.[1] ?? null)
    }
    window.addEventListener("hashchange", onHashChange)
    return () => window.removeEventListener("hashchange", onHashChange)
  }, [])

  const finishInvite = useCallback(() => {
    window.history.replaceState(null, "", window.location.pathname + window.location.search)
    setInvitationToken(null)
    setPlatformInvitationToken(null)
  }, [])

  useEffect(() => {
    document.title = invitationToken || platformInvitationToken ? "Convite | Planora" : user?.role === "superadmin" ? "Superadmin | Planora" : user ? "Minhas empresas | Planora" : "Entrar | Planora"
  }, [user, invitationToken, platformInvitationToken])

  if (checking) {
    return <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground" role="status">Verificando sessão...</div>
  }

  if (offlineScope && !user) {
    return <div data-planora-food="offline">
      <Suspense fallback={<p role="status" className="p-6 text-sm">Carregando fila local...</p>}>
        <OfflineWaiterPanel companyId={offlineScope.companyId} companyName={offlineScope.companyName}
          userId={offlineScope.userId} offlineOnly onReconnect={()=>{setOfflineScope(null);setCheckRevision(v=>v+1)}}/>
      </Suspense>
    </div>
  }

  if (startupError) {
    return (
      <main data-planora-ios-auth="error" className="flex min-h-svh items-center justify-center p-6">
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
            {recoverFoodWaiterScope() && <Button variant="outline" className="w-full"
              onClick={()=>{const scope=recoverFoodWaiterScope();if(scope){setOfflineScope(scope);setStartupError("")}}}>
              Abrir rascunhos offline do garçom
            </Button>}
          </CardContent>
        </Card>
      </main>
    )
  }

  if (platformInvitationToken) {
    return <Suspense fallback={<p role="status" className="p-8 text-sm text-muted-foreground">Carregando convite administrativo...</p>}>
      <AcceptPlatformInvitation token={platformInvitationToken} user={user} onAuthenticated={authenticated}
        onComplete={finishInvite} onLogout={logout} />
    </Suspense>
  }

  if (invitationToken) {
    return <Suspense fallback={<p role="status" className="p-8 text-sm text-muted-foreground">Carregando convite...</p>}>
      <AcceptInvite token={invitationToken} user={user} onAuthenticated={authenticated} onComplete={finishInvite} onLogout={logout} />
    </Suspense>
  }

  if (!user) {
    return (
      <main data-planora-ios-auth="true" className="flex min-h-svh w-full items-center justify-center p-6 md:p-10 max-md:bg-[#f5f5f7] max-md:px-4">
        <div className="w-full max-w-sm"><LoginForm onAuthenticated={authenticated} /></div>
      </main>
    )
  }

  if (user.role === "superadmin" && user.mustEnrollMfa) {
    return <main data-planora-ios-auth="setup" className="min-h-svh bg-white px-4 py-8 sm:px-6" aria-label="Configuração obrigatória de segurança">
      <div className="mx-auto mb-6 flex max-w-4xl items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Proteja sua conta de Superadmin</h1>
          <p className="mt-1 text-sm text-muted-foreground">Em produção, o autenticador é obrigatório antes de acessar empresas e relatórios.</p>
        </div>
        <Button variant="outline" onClick={() => void logout()} disabled={busy}>Sair</Button>
      </div>
      <Suspense fallback={<p role="status">Carregando configuração de segurança...</p>}>
        <SecurityPage onAccessRevoked={sessionExpired} refreshKey={checkRevision} mfaMandatory
          onMfaEnabled={() => setCheckRevision(value => value + 1)} />
      </Suspense>
    </main>
  }

  if (user.role !== "superadmin") {
    return <Suspense fallback={<p role="status" className="p-8 text-sm text-muted-foreground">Carregando empresas...</p>}>
      <TenantWorkspace user={user} onLogout={logout} busy={busy} onSessionExpired={sessionExpired} />
    </Suspense>
  }

  return (
    <Suspense fallback={<div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground" role="status">Carregando Superadmin...</div>}>
      <SuperadminDashboard user={user} onLogout={logout} onSessionExpired={sessionExpired}
        busy={busy} logoutError={logoutError} />
    </Suspense>
  )
}
