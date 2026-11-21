import type { AdminOverview, AuthUser } from "@/lib/auth-client"
import { ArrowUpRight, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ChannelBreakdownChart } from "@/components/channel-breakdown-chart"
import { ConversationVolumeChart } from "@/components/conversation-volume-chart"
import { CsatResponsesChart } from "@/components/csat-responses-chart"
import { FirstReplyTimeChart } from "@/components/first-reply-time-chart"
import { RecentConversations } from "@/components/recent-conversations"
import { DashboardStats } from "@/components/stats"
import { SupportActivity } from "@/components/support-activity"

export function Dashboard({ data, user, onCompanies, onCreate }: {
  data: AdminOverview
  user: AuthUser
  onCompanies: () => void
  onCreate: () => void
}) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "America/Sao_Paulo" }).format(new Date()))
  const greeting = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite"
  const displayName = user.email.split("@")[0].replace(/[._-]+/g, " ").trim()
  return (
    <div className="space-y-4" data-planora-ui="efferd-dashboard-3-white" data-planora-ios-page="overview">
      <section data-planora-ios-welcome className="flex flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-[#e4eee6] bg-gradient-to-r from-[#effaf2] via-white to-white p-5 sm:flex-row sm:items-center sm:p-7" aria-label="Boas-vindas ao Superadmin">
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#278257]">Seu espaço de gestão</p>
          <h2 className="text-[25px] font-semibold tracking-[-.05em] text-[#1d2a21] sm:text-[30px]">{greeting} <span aria-hidden="true">👋</span>{displayName ? ", " + displayName : ""}</h2>
          <p className="max-w-lg text-sm text-[#64776a]">Acompanhe seus cadastros, analise o crescimento e organize suas empresas.</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={onCompanies} className="bg-white text-[13px] shadow-none">
            Ver empresas <ArrowUpRight className="size-4" />
          </Button>
          {user.platformRole !== "viewer" && <Button type="button" onClick={onCreate} className="bg-[#137d4f] text-[13px] text-white hover:bg-[#0e6941]">
            <Plus className="size-4" /> Criar empresa
          </Button>}
        </div>
      </section>
      <section data-planora-ios-kpis="true" className="grid grid-cols-2 gap-4 xl:grid-cols-4" aria-label="Indicadores do Superadmin">
        <DashboardStats summary={data.summary} />
      </section>
      <section className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(275px,1fr)]" aria-label="Crescimento e situação das empresas">
        <ConversationVolumeChart trend={data.trend} total={data.summary.totalCompanies} />
        <ChannelBreakdownChart summary={data.summary} />
      </section>
      <section className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2" aria-label="Cadastros e tendências">
        <CsatResponsesChart trend={data.trend} total={data.summary.totalCompanies} />
        <FirstReplyTimeChart trend={data.weeklyTrend} total={data.summary.totalCompanies} />
      </section>
      <section className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(260px,1fr)]" aria-label="Empresas e atividade">
        <RecentConversations companies={data.companies} onCompanies={onCompanies} />
        <SupportActivity activity={data.activity} />
      </section>
    </div>
  )
}
