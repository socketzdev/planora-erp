import { useCallback, useEffect, useState } from "react"
import { AlertCircle, Check, RefreshCw, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Card, CardContent } from "@/components/ui/card"
import { adminClient, AuthApiError, type AdminOverview, type AuthUser } from "@/lib/auth-client"
import { CreateCompanyDialog } from "./create-company-dialog"
import { DashboardShell } from "./dashboard-shell"
import { FirstRunOverview, PopulatedOverview } from "./overview-experience"

type Props = {
  user: AuthUser
  onLogout: () => Promise<void>
  onSessionExpired: () => void
  busy: boolean
  logoutError: string
}
type Section = "overview" | "companies"

function greeting() {
  const hour = new Date().getHours()
  return hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite"
}
function firstName(email: string) {
  const value = email.split("@")[0].split(/[._-]/)[0] || "Admin"
  return value.charAt(0).toLocaleUpperCase("pt-BR") + value.slice(1)
}

export function SuperadminDashboard({ user, onLogout, onSessionExpired, busy, logoutError }: Props) {
  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [revision, setRevision] = useState(0)
  const [activeSection, setActiveSection] = useState<Section>("overview")
  const [createOpen, setCreateOpen] = useState(false)
  const [notice, setNotice] = useState("")

  useEffect(() => {
    let current = true
    adminClient.overview()
      .then(result => {
        if (!current) return
        setOverview(result)
        setError("")
      })
      .catch(reason => {
        if (!current) return
        if (reason instanceof AuthApiError && reason.code === "UNAUTHENTICATED") {
          onSessionExpired()
          return
        }
        setError(reason instanceof Error ? reason.message : "Não foi possível carregar os dados.")
      })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [revision, onSessionExpired])

  const refresh = useCallback(() => {
    setLoading(true)
    setRevision(previous => previous + 1)
  }, [])

  const navigate = useCallback((section: Section) => {
    if (section === "companies" && overview?.summary.totalCompanies === 0) {
      setCreateOpen(true)
      return
    }
    setActiveSection(section)
    if (section === "overview") {
      document.getElementById("planora-main-scroll")?.scrollTo({ top: 0, behavior: "smooth" })
    } else {
      document.getElementById("companies-table")?.scrollIntoView({ behavior: "smooth", block: "start" })
    }
  }, [overview?.summary.totalCompanies])

  function created(name: string) {
    setNotice("Empresa “" + name + "” cadastrada com sucesso.")
    setActiveSection("overview")
    document.getElementById("planora-main-scroll")?.scrollTo({ top: 0, behavior: "smooth" })
    refresh()
  }

  return (
    <DashboardShell user={user} activeSection={activeSection} onNavigate={navigate}
      onCreate={() => setCreateOpen(true)} showCreateButton={(overview?.summary.totalCompanies ?? 0) > 0} onRefresh={refresh} refreshing={loading}
      onLogout={onLogout} loggingOut={busy}>
      <div data-planora-design="purposeful-overview-2026" className="space-y-6">
        <section className="flex items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-[11px] font-medium text-[#859688]">{greeting()}, {firstName(user.email)} <span role="img" aria-label="Aceno">👋</span></p>
            <h1 className="text-[26px] font-semibold tracking-[-.055em] text-[#17281D] sm:text-[29px]">Visão geral</h1>
            <p className="mt-1.5 text-[12px] text-[#87978B]">
              {overview?.summary.totalCompanies === 0 ? "Vamos começar a estruturar sua plataforma." : "Um panorama dos negócios da Planora."}
            </p>
          </div>
        </section>

        {notice && (
          <div className="flex items-center gap-2 rounded-lg border border-[#D8EDDE] bg-[#F4FBF5] px-3 py-2 text-[11px] text-[#157347]" role="status">
            <Check className="size-3.5" />
            <span className="min-w-0 flex-1">{notice}</span>
            <Button size="icon-xs" variant="ghost" aria-label="Fechar aviso" onClick={() => setNotice("")}><X className="size-3" /></Button>
          </div>
        )}
        {logoutError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{logoutError}</p>}
        {error && !overview ? (
          <Card className="rounded-xl border-[#F1DADA] py-8 shadow-none">
            <CardContent className="flex flex-col items-center gap-3 text-center">
              <AlertCircle className="size-7 text-rose-500" />
              <p className="text-[13px] font-semibold">Não foi possível carregar o dashboard</p>
              <p role="alert" className="max-w-md text-[11px] text-muted-foreground">{error}</p>
              <Button variant="outline" size="sm" onClick={refresh}><RefreshCw className="size-3.5" /> Tentar novamente</Button>
            </CardContent>
          </Card>
        ) : (
          <>
            {error && <p role="alert" className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
              Falha ao atualizar. Exibindo os últimos dados carregados: {error}
            </p>}
            {loading && !overview ? (
              <div className="grid gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,.85fr)]" aria-label="Carregando visão geral" role="status">
                <Skeleton className="h-[415px] rounded-[20px]" />
                <Skeleton className="h-[415px] rounded-[20px]" />
              </div>
            ) : overview?.summary.totalCompanies === 0 ? (
              <FirstRunOverview onCreate={() => setCreateOpen(true)} />
            ) : overview ? (
              <PopulatedOverview data={overview} onCompanies={() => navigate("companies")} />
            ) : null}
          </>
        )}
        <footer className="flex items-center justify-between pt-1 text-[10px] text-[#B2BBB3]">
          <span>© {new Date().getFullYear()} Planora</span>
          <span>Console administrativo</span>
        </footer>
      </div>
      <CreateCompanyDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={created} />
    </DashboardShell>
  )
}
