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
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" data-planora-ui="efferd-dashboard-3-white">
      <DashboardStats summary={data.summary} />
      <ConversationVolumeChart trend={data.trend} total={data.summary.totalCompanies} />
      <ChannelBreakdownChart summary={data.summary} />
      <CsatResponsesChart trend={data.trend} total={data.summary.totalCompanies} />
      <FirstReplyTimeChart trend={data.trend} total={data.summary.totalCompanies} />
      <TeamOnDuty summary={data.summary} onCompanies={onCompanies} />
      <RecentConversations companies={data.companies} onCompanies={onCompanies} />
      <SupportActivity companies={data.companies} />
    </div>
  )
}
