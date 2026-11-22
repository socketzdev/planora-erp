import { lazy, Suspense, useCallback, useEffect, useState } from "react"
import { AlertCircle, CheckCircle2, RefreshCw, X } from "lucide-react"
import type { AdminOverview, AuthUser } from "@/lib/auth-client"
import { adminClient, AuthApiError } from "@/lib/auth-client"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { DashboardSkeleton } from "@/components/dashboard-skeleton"
const Dashboard = lazy(() => import("@/components/dashboard").then(module => ({ default: module.Dashboard })))
import { DashboardShell } from "./dashboard-shell"
import { CreateCompanyDialog } from "./create-company-dialog"
import { CompaniesPage } from "./companies-page"
import type { Section } from "@/components/app-shell"
const SecurityPage = lazy(() => import("./security-page").then(module => ({ default: module.SecurityPage })))
const IntegrationsPage = lazy(() => import("./integrations-page").then(module => ({ default: module.IntegrationsPage })))
const PlatformTeamPage = lazy(() => import("./platform-team-page").then(module => ({ default: module.PlatformTeamPage })))
const ReportsPage = lazy(() => import("./reports-page").then(module => ({ default: module.ReportsPage })))
const BillingPage = lazy(() => import("./billing-page").then(module => ({ default: module.BillingPage })))
const CompanyDetailsPage = lazy(() => import("./company-details-page").then(module => ({ default: module.CompanyDetailsPage })))
const TenantWorkspace = lazy(() => import("@/components/tenant/tenant-workspace").then(module => ({default:module.TenantWorkspace})))

type CompanyRoute = { companyId: string; view: "details" | "panel" }

function companyRouteFromLocation(): CompanyRoute | null {
  const path = window.location.pathname.replace(/\/+$/, "")
  const match = /^\/superadmin\/companies\/([^/]+)(?:\/(painel))?$/.exec(path)
  return match ? { companyId: match[1], view: match[2] ? "panel" : "details" } : null
}

function sectionFromLocation(): Section {
  const path = window.location.pathname.replace(/\/+$/, "") || "/"
  return (path === "/superadmin/companies" || path.startsWith("/superadmin/companies/")) ? "companies" : path === "/superadmin/reports" ? "reports" : path === "/superadmin/security" ? "security" : path === "/superadmin/integrations" ? "integrations" : path === "/superadmin/team" ? "team" : (path === "/superadmin/financeiro" || path === "/superadmin/billing") ? "billing" : "overview"
}
type Props = {
  user: AuthUser
  onLogout: () => Promise<void>
  onSessionExpired: () => void
  busy: boolean
  logoutError: string
}

export function SuperadminDashboard({user,onLogout,onSessionExpired,busy,logoutError}:Props){
  const [overview,setOverview]=useState<AdminOverview|null>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [revision,setRevision]=useState(0)
  const [activeSection,setActiveSection]=useState<Section>(sectionFromLocation)
  const [companyRoute,setCompanyRoute]=useState<CompanyRoute | null>(companyRouteFromLocation)
  const [dialogOpen,setDialogOpen]=useState(false)
  const [notice,setNotice]=useState("")

  useEffect(()=>{
    let alive=true
    adminClient.overview()
      .then(data=>{if(!alive)return;setOverview(data);setError("")})
      .catch(reason=>{
        if(!alive)return
        if(reason instanceof AuthApiError && (reason.code==="UNAUTHENTICATED" || reason.code==="FORBIDDEN")){
          onSessionExpired()
          return
        }
        setError(reason instanceof Error?reason.message:"Falha ao carregar o painel.")
      })
      .finally(()=>{if(alive)setLoading(false)})
    return ()=>{alive=false}
  },[revision,onSessionExpired])

  useEffect(() => {
    const handlePopState = () => { setActiveSection(sectionFromLocation()); setCompanyRoute(companyRouteFromLocation()) }
    window.addEventListener("popstate", handlePopState)
    return () => window.removeEventListener("popstate", handlePopState)
  }, [])

  const refresh=useCallback(()=>{
    setLoading(true)
    setRevision(value=>value+1)
  },[])

  const navigate=useCallback((section:Section)=>{
    const destination = section === "overview" ? "/superadmin" : section === "billing" ? "/superadmin/financeiro" : "/superadmin/" + section
    if (window.location.pathname !== destination) window.history.pushState(null, "", destination)
    setActiveSection(section)
    setCompanyRoute(null)
    document.getElementById("planora-main-scroll")?.scrollTo({top:0,behavior:"smooth"})
  },[])

  const openCompany = useCallback((companyId: string, view: "details" | "panel" = "details") => {
    const destination = "/superadmin/companies/" + encodeURIComponent(companyId) +
      (view === "panel" ? "/painel" : "")
    if (window.location.pathname !== destination) window.history.pushState(null, "", destination)
    setActiveSection("companies")
    setCompanyRoute({ companyId, view })
    document.getElementById("planora-main-scroll")?.scrollTo({top:0,behavior:"smooth"})
  }, [])

  function created(name:string){
    setNotice('Empresa “'+name+'” criada com sucesso.')
    navigate("companies")
    refresh()
  }

  // Both authenticated owners and this scoped administrative route mount the
  // SAME TenantWorkspace tree. No replica or alternative Food interface.
  if(companyRoute?.view==="panel")return (
    <Suspense fallback={<div role="status" className="min-h-svh bg-white p-8 text-sm text-muted-foreground">Abrindo painel do proprietário...</div>}>
      <TenantWorkspace key={companyRoute.companyId} adminCompanyId={companyRoute.companyId}
        user={user} busy={busy} onLogout={onLogout} onSessionExpired={onSessionExpired}
        onReturnToSuperadmin={()=>openCompany(companyRoute.companyId,"details")}/>
    </Suspense>
  )

  return (
    <DashboardShell user={user} activeSection={activeSection} onNavigate={navigate} onOpenCompany={id => openCompany(id)}
      onCreate={()=>{ if (user.platformRole !== "viewer") setDialogOpen(true) }} onRefresh={refresh} refreshing={loading}
      onLogout={onLogout} loggingOut={busy}>
      <div className="space-y-4" data-planora-design="efferd-dashboard-3-white">
        {activeSection === "overview" && <h1 className="sr-only">Visão geral do Superadmin Planora</h1>}
        {notice&&(
          <div role="status" className="flex items-center gap-2 rounded-lg border border-[#d1e9da] bg-[#f1faf4] px-3 py-2 text-[12px] text-[#176b47]">
            <CheckCircle2 className="size-4" />
            <span className="min-w-0 flex-1">{notice}</span>
            <Button variant="ghost" size="icon-xs" onClick={()=>setNotice("")} aria-label="Dispensar aviso"><X className="size-3.5"/></Button>
          </div>
        )}
        {logoutError&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700">{logoutError}</p>}
        {activeSection === "companies" ? (
          companyRoute ? (
            <Suspense fallback={<DashboardSkeleton />}>
              <CompanyDetailsPage key={companyRoute.companyId} companyId={companyRoute.companyId}
                view={companyRoute.view} readOnly={user.platformRole === "viewer"}
                canDelete={user.platformRole === "owner"} refreshKey={revision}
                onBack={() => navigate("companies")}
                onDetails={() => openCompany(companyRoute.companyId,"details")}
                onOpenPanel={() => openCompany(companyRoute.companyId,"panel")}
                onUpdated={refresh} onAccessRevoked={onSessionExpired} />
            </Suspense>
          ) : (
            <CompaniesPage onCreate={() => setDialogOpen(true)} readOnly={user.platformRole === "viewer"}
              isPlatformOwner={user.platformRole === "owner"}
              summary={overview?.summary ?? null}
              onOpenDetails={id => openCompany(id)}
              onAccessRevoked={onSessionExpired} onUpdated={refresh} refreshKey={revision} />
          )
        ) : activeSection === "reports" ? (
          <Suspense fallback={<DashboardSkeleton />}>
            <ReportsPage data={overview} loading={loading} error={error}
              onRefresh={refresh} onCompanies={() => navigate("companies")} />
          </Suspense>
        ) : activeSection === "team" ? (
          <Suspense fallback={<DashboardSkeleton />}>
            <PlatformTeamPage user={user} onAccessRevoked={onSessionExpired} />
          </Suspense>
        ) : activeSection === "billing" ? (
          <Suspense fallback={<DashboardSkeleton />}>
            <BillingPage readOnly={user.platformRole !== "owner"} onAccessRevoked={onSessionExpired} refreshKey={revision} />
          </Suspense>
        ) : activeSection === "security" ? (
          <Suspense fallback={<DashboardSkeleton />}>
            <SecurityPage onAccessRevoked={onSessionExpired} refreshKey={revision} mfaMandatory={user.mfaMandatory} />
          </Suspense>
        ) : activeSection === "integrations" ? (
          <Suspense fallback={<DashboardSkeleton />}>
            <IntegrationsPage onCompanies={() => navigate("companies")} />
          </Suspense>
        ) : error&&!overview?(
          <Card className="rounded-xl border-border py-9 shadow-none">
            <CardContent className="flex flex-col items-center gap-3 text-center">
              <AlertCircle className="size-6 text-red-500"/>
              <p className="text-[13px] font-semibold">Não foi possível carregar o Superadmin</p>
              <p role="alert" className="max-w-md text-[12px] text-muted-foreground">{error}</p>
              <Button variant="outline" size="sm" onClick={refresh}><RefreshCw className="size-4"/> Tentar novamente</Button>
            </CardContent>
          </Card>
        ):(
          <>
            {error&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700">
              Falha ao atualizar. Exibindo os últimos dados disponíveis: {error}
            </p>}
            {loading&&!overview?<DashboardSkeleton />:overview?(
              <Suspense fallback={<DashboardSkeleton />}>
                <Dashboard data={overview} user={user} onCompanies={()=>navigate("companies")} onCreate={()=>setDialogOpen(true)}/>
              </Suspense>
            ):null}
          </>
        )}
      </div>
      {user.platformRole !== "viewer" && (
        <CreateCompanyDialog open={dialogOpen} onOpenChange={setDialogOpen} onCreated={created}
          onCheckCompanies={() => { navigate("companies"); refresh() }}
          onAccessRevoked={onSessionExpired} canAssignPlan={user.platformRole === "owner"} />
      )}
    </DashboardShell>
  )
}
