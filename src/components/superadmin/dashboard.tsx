import { useCallback, useEffect, useState } from "react"
import { AlertCircle, Check, Plus, RefreshCcw, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { adminClient, AuthApiError, type AdminOverview, type AuthUser } from "@/lib/auth-client"
import { CreateCompanyDialog } from "./create-company-dialog"
import { DashboardShell } from "./dashboard-shell"
import { CompaniesTable, GrowthPanel, OperationsBento, PlatformPanel } from "./overview-panels"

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

function friendlyName(email: string) {
  const first = email.split("@")[0].split(/[._-]/)[0] || "Admin"
  return first[0].toLocaleUpperCase("pt-BR") + first.slice(1)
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
    setActiveSection(section)
    if (section === "overview") {
      document.getElementById("planora-main-scroll")?.scrollTo({ top: 0, behavior: "smooth" })
    } else {
      document.getElementById("companies-table")?.scrollIntoView({ behavior: "smooth", block: "start" })
    }
  }, [])

  const goGrowth = useCallback(() => {
    setActiveSection("overview")
    document.getElementById("growth-chart")?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [])

  function companyCreated(name: string) {
    setNotice("Empresa “" + name + "” cadastrada com sucesso.")
    refresh()
    navigate("companies")
  }

  return (
    <DashboardShell user={user} activeSection={activeSection} onNavigate={navigate}
      onCreate={() => setCreateOpen(true)} onRefresh={refresh} refreshing={loading}
      onLogout={onLogout} loggingOut={busy}>
      <div className="space-y-7" data-planora-design="console-nov2026">
        <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="mb-3 flex items-center gap-2">
              <Badge variant="outline" className="border-[#E3ECE5] bg-[#FAFCFA] px-2.5 py-1 text-[10px] font-semibold tracking-[.12em] text-[#53735D]">
                VISÃO GERAL
              </Badge>
              <span className="text-[11px] text-[#A0AFA3]">Superadmin</span>
            </div>
            <h1 className="text-[32px] font-semibold leading-[1.1] tracking-[-.065em] text-[#17251C] sm:text-[38px]">
              Sua plataforma, em perspectiva.
            </h1>
            <p className="mt-3 text-[13px] leading-relaxed text-[#819185]">
              {greeting()}, {friendlyName(user.email)}. Acompanhe empresas e crescimento em um só lugar.
            </p>
          </div>
          <Button onClick={() => setCreateOpen(true)}
            className="h-10 rounded-[11px] bg-[#177D50] px-5 text-[12px] font-semibold text-white shadow-[0_4px_13px_-8px_rgba(0,90,48,.5)] hover:bg-[#116941]">
            <Plus className="size-4" /> Criar empresa
          </Button>
        </section>

        {notice && <div role="status" className="flex items-center gap-3 rounded-xl border border-[#DCEDE0] bg-[#F4FAF5] px-4 py-3 text-[12px] text-[#19754C]">
          <Check className="size-4 shrink-0" />
          <span className="flex-1">{notice}</span>
          <Button variant="ghost" size="icon-xs" onClick={() => setNotice("")} aria-label="Fechar aviso" className="hover:bg-[#E6F4E9]">
            <X className="size-3.5" />
          </Button>
        </div>}
        {logoutError && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-xs text-red-700">{logoutError}</p>}

        {error && !overview ? (
          <Card className="rounded-[20px] border-[#ECDCDC] bg-white py-10 shadow-none">
            <CardContent className="flex flex-col items-center gap-3 text-center">
              <AlertCircle className="size-8 text-rose-500" />
              <p className="text-[14px] font-semibold">Não foi possível carregar a visão geral</p>
              <p role="alert" className="max-w-md text-[12px] text-[#8B998E]">{error}</p>
              <Button variant="outline" onClick={refresh} className="mt-2 rounded-lg"><RefreshCcw className="size-4" /> Tentar novamente</Button>
            </CardContent>
          </Card>
        ) : (
          <>
            {error && <p role="alert" className="rounded-lg border border-rose-100 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              Falha ao atualizar. Exibindo dados anteriores: {error}
            </p>}
            <OperationsBento data={overview} loading={loading} onCompanies={() => navigate("companies")} onGrowth={goGrowth} />
            <section className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(315px,.85fr)]" aria-label="Análises da plataforma">
              <GrowthPanel data={overview} loading={loading} onCreate={() => setCreateOpen(true)} />
              <PlatformPanel data={overview} loading={loading} onCompanies={() => navigate("companies")} />
            </section>
            <CompaniesTable data={overview} loading={loading} onCreate={() => setCreateOpen(true)} />
          </>
        )}

        <footer className="flex items-center justify-between border-t border-[#EFF2EF] pt-4 text-[11px] text-[#A2AEA5]">
          <span>Planora · Console administrativo</span>
          <span>Dados da plataforma</span>
        </footer>
      </div>
      <CreateCompanyDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={companyCreated} />
    </DashboardShell>
  )
}
