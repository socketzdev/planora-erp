import type { ReactNode } from "react"
import type { AuthUser } from "@/lib/auth-client"
import { AppShell } from "@/components/app-shell"
import type { Section } from "@/components/app-shell"

export function DashboardShell(props: {
  user: AuthUser
  activeSection: Section
  onNavigate: (section: Section) => void
  onOpenCompany?: (companyId: string) => void
  onCreate: () => void
  showCreateButton?: boolean
  onRefresh: () => void
  refreshing: boolean
  onLogout: () => Promise<void>
  loggingOut: boolean
  children: ReactNode
}) {
  return <AppShell {...props} />
}
