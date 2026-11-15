import { useCallback, useEffect, useState } from "react"
import { AlertCircle, ArrowUpRight, Check, Plus, RefreshCw, Sparkles, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { adminClient, AuthApiError, type AdminOverview, type AuthUser } from "@/lib/auth-client"
import { CreateCompanyDialog } from "./create-company-dialog"
import { DashboardShell } from "./dashboard-shell"
import { CompaniesTable, GrowthChart, OverviewStats, PlatformPanel } from "./overview-panels"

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
  return value[0].toLocaleUpperCase("pt-BR") + value.slice(1)
}

export function SuperadminDashboard({ user, onLogout, onSessionExpired, busy, logoutError }: Props) {
  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [refreshKey, setRefreshKey] = useState(0)
  const [activeSection, setActiveSection] = useState<Section>("overview")
  const [creating, setCreating] = useState(false)
  const [notice, setNotice] = useState("")

  useEffect(() => {
    let alive = true
    adminClient.overview()
      .then(data => {
        if (!alive) return
        setOverview(data)
        setError("")
      })
      .catch(reason => {
        if (!alive) return
        if (reason instanceof AuthApiError && reason.code === "UNAUTHENTICATED") {
          onSessionExpired()
          return
        }
        setError(reason instanceof Error ? reason.message : "Falha ao carregar os dados da plataforma.")
      })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [refreshKey, onSessionExpired])

  const refresh = useCallback(() => {
    setLoading(true)
    setRefreshKey(value => value + 1)
  }, [])

  const navigate = useCallback((section: Section) => {
    setActiveSection(section)
    if (section === "overview") {
      document.getElementById("planora-main-scroll")?.scrollTo({ top: 0, behavior: "smooth" })
      return
    }
    document.getElementById("companies-table")?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [])

  const goChart = useCallback(() => {
    setActiveSection("overview")
    document.getElementById("growth-chart")?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [])

  function companyCreated(name: string) {
    setNotice("Empresa “" + name + "” cadastrada com sucesso.")
    refresh()
    navigate("companies")
  }

  const displayName = firstName(user.email)
  return (
    <DashboardShell user={user} activeSection={activeSection} onNavigate={navigate}
      onRefresh={refresh} refreshing={loading}
      onLogout={onLogout} loggingOut={busy}>
      <div className="space-y-5">
        <section className="relative isolate overflow-hidden rounded-[24px] border border-[#006840] bg-[linear-gradient(112deg,#075b40_0%,#08764c_52%,#0b9360_100%)] px-6 py-7 text-white shadow-[0_18px_32px_-23px_rgba(0,92,55,.5)] sm:px-8 sm:py-8 lg:px-10" aria-label="Boas-vindas ao Superadmin">
          <div className="pointer-events-none absolute -right-28 -top-44 -z-10 size-[430px] rounded-full border border-white/15 bg-[radial-gradient(circle_at_center,rgba(168,244,195,.2),transparent_65%)]" aria-hidden="true" />
          <div className="pointer-events-none absolute -right-12 -top-28 -z-10 size-[290px] rounded-full border border-white/10" aria-hidden="true" />
          <div className="pointer-events-none absolute bottom-0 right-0 -z-10 h-[65%] w-[52%] bg-[linear-gradient(125deg,transparent,rgba(182,255,195,.13))]" aria-hidden="true" />
          <div className="relative flex flex-col items-start justify-between gap-7 md:flex-row md:items-end">
            <div className="min-w-0">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[10px] font-semibold tracking-[.12em] text-[#daf7e6]">
                <Sparkles className="size-3.5" /> PLANORA / SUPERADMIN
              </div>
              <h1 className="text-[29px] font-semibold leading-[1.15] tracking-[-.065em] sm:text-[38px]">
                {greeting()}, {displayName} <span role="img" aria-label="Aceno">👋</span>
              </h1>
              <p className="mt-3 max-w-[430px] text-[13px] leading-relaxed text-white/75">
                Seu espaço de gestão. Todas as empresas da Planora, em uma visão clara.
              </p>
            </div>
            <div className="flex w-full shrink-0 flex-col gap-3 sm:w-auto sm:flex-row md:items-center">
              <div className="hidden items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-xs text-white/90 lg:flex">
                <span className="size-2 rounded-full bg-[#b5f8bf] shadow-[0_0_8px_#b5f8bf]" />
                Planora Food
              </div>
              <Button onClick={() => setCreating(true)}
                className="h-11 rounded-xl border border-white/80 bg-white px-5 text-xs font-semibold text-[#076942] shadow-[0_5px_14px_rgba(0,36,15,.1)] hover:bg-[#effaf1]">
                <Plus className="size-4" /> Criar empresa <ArrowUpRight className="ml-1 size-3.5" />
              </Button>
            </div>
          </div>
        </section>

        {notice && (
          <div role="status" className="flex items-center gap-3 rounded-xl border border-[#d6ebd9] bg-[#f0f9f2] px-4 py-3 text-xs text-[#126d48]">
            <Check className="size-4 shrink-0" />
            <span className="flex-1">{notice}</span>
            <Button variant="ghost" size="icon-xs" onClick={() => setNotice("")} aria-label="Dispensar aviso"
              className="text-[#408363] hover:bg-[#dff1e5]"><X className="size-3.5" /></Button>
          </div>
        )}
        {logoutError && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-xs text-rose-700">{logoutError}</p>}

        {error && !overview ? (
          <Card className="rounded-[20px] border-rose-200 bg-white py-10 shadow-none">
            <CardContent className="flex flex-col items-center gap-3 text-center">
              <AlertCircle className="size-8 text-rose-500" />
              <p className="text-sm font-semibold">Não foi possível carregar a visão geral</p>
              <p role="alert" className="max-w-md text-xs text-[#8e9990]">{error}</p>
              <Button variant="outline" onClick={refresh} className="mt-2 rounded-xl">
                <RefreshCw className="size-4" /> Tentar novamente
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            {error && <p role="alert" className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              Não foi possível atualizar os dados. Exibindo os últimos dados carregados: {error}
            </p>}
            <OverviewStats data={overview} loading={loading} onCompanies={() => navigate("companies")} onChart={goChart} />

            <section className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(320px,.78fr)_minmax(0,1.35fr)]"
              aria-label="Análises da plataforma">
              <PlatformPanel data={overview} loading={loading} onCompanies={() => navigate("companies")} />
              <GrowthChart data={overview} loading={loading} onCreate={() => setCreating(true)} />
            </section>

            <CompaniesTable data={overview} loading={loading} onCreate={() => setCreating(true)} />
          </>
        )}
        <div className="flex items-center justify-between border-t border-[#e9efeb] pt-4 text-[11px] text-[#a1aca3]">
          <span>Planora · Superadmin</span>
          <span>Dados da sua plataforma</span>
        </div>
      </div>
      <CreateCompanyDialog open={creating} onOpenChange={setCreating} onCreated={companyCreated} />
    </DashboardShell>
  )
}
