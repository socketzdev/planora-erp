import type { AdminOverview } from "@/lib/auth-client"
import { ChannelBreakdownChart } from "@/components/channel-breakdown-chart"
import { ConversationVolumeChart } from "@/components/conversation-volume-chart"
import { CsatResponsesChart } from "@/components/csat-responses-chart"
import { FirstReplyTimeChart } from "@/components/first-reply-time-chart"
import { RecentConversations } from "@/components/recent-conversations"
import { DashboardStats } from "@/components/stats"
import { SupportActivity } from "@/components/support-activity"
import { TeamOnDuty } from "@/components/team-on-duty"

export function Dashboard({ data, onCompanies }: {
  data: AdminOverview
  onCompanies: () => void
}) {
  return (
    <div className="space-y-4" data-planora-ui="efferd-dashboard-3-white">
      <section className="grid grid-cols-2 gap-4 xl:grid-cols-4" aria-label="Indicadores do Superadmin">
        <DashboardStats summary={data.summary} />
      </section>
      <section className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(275px,1fr)]" aria-label="Crescimento e situação das empresas">
        <ConversationVolumeChart trend={data.trend} total={data.summary.totalCompanies} />
        <ChannelBreakdownChart summary={data.summary} />
      </section>
      <section className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2" aria-label="Cadastros e tendências">
        <CsatResponsesChart trend={data.trend} total={data.summary.totalCompanies} />
        <FirstReplyTimeChart trend={data.trend} total={data.summary.totalCompanies} />
      </section>
      <section className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(270px,1fr)_minmax(0,3fr)]" aria-label="Plataforma e empresas">
        <TeamOnDuty summary={data.summary} onCompanies={onCompanies} />
        <RecentConversations companies={data.companies} onCompanies={onCompanies} />
      </section>
      <SupportActivity companies={data.companies} />
    </div>
  )
}
