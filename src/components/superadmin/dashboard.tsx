import { useCallback, useEffect, useState } from "react"
import { AlertCircle, Check, Plus, RefreshCw, X } from "lucide-react"

import { Badge } from "@/components/ui/badge"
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
      onCreate={() => setCreating(true)} onRefresh={refresh} refreshing={loading}
      onLogout={onLogout} loggingOut={busy}>
      <div className="space-y-6">
        <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <Badge variant="muted" className="mb-3 gap-2 rounded-md border-transparent bg-[#eef4ef] px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[.11em] text-[#607c68]">
              <span className="size-1.5 rounded-full bg-[#0fa268]" /> Visão geral
            </Badge>
            <h1 className="text-[28px] font-semibold leading-tight tracking-[-.06em] text-[#18251c] sm:text-[33px]">
              {greeting()}, {displayName} <span role="img" aria-label="Aceno" className="inline-block text-[.85em]">👋</span>
            </h1>
            <p className="mt-2 text-[13px] text-[#8d9a91]">
              Um panorama simples e completo do seu ecossistema Planora.
            </p>
          </div>
          <Button onClick={() => setCreating(true)}
            className="h-10 w-full rounded-xl bg-[#087a4e] px-5 text-xs font-semibold text-white shadow-[0_3px_10px_rgba(5,118,70,.12)] hover:bg-[#076743] sm:w-auto">
            <Plus className="size-4" /> Criar empresa
          </Button>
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

            <section className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(340px,1fr)]"
              aria-label="Análises da plataforma">
              <GrowthChart data={overview} loading={loading} onCreate={() => setCreating(true)} />
              <PlatformPanel data={overview} loading={loading} onCompanies={() => navigate("companies")} />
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
