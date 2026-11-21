import type { ReactNode } from "react"
import type { AuthUser } from "@/lib/auth-client"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/app-sidebar"
import { AppHeader } from "@/components/app-header"
import { MobileTabBar } from "@/components/mobile-tab-bar"

export type Section = "overview" | "companies" | "reports" | "security" | "integrations" | "team" | "billing"
export type ShellProps = {
  user: AuthUser
  activeSection: Section
  onNavigate: (section: Section) => void
  onOpenCompany?: (companyId: string) => void
  onCreate: () => void
  onRefresh: () => void
  refreshing: boolean
  onLogout: () => Promise<void>
  loggingOut: boolean
  children: ReactNode
}

export function AppShell(props: ShellProps) {
  return (
    <SidebarProvider
      defaultOpen
      className="relative h-dvh min-h-0 overflow-hidden bg-sidebar text-foreground"
      style={{ "--sidebar-width": "16rem", "--sidebar-width-icon": "3.25rem" } as React.CSSProperties}
    >
      <AppSidebar {...props} />
      <SidebarInset
        data-planora-ios-mobile="true"
        className="min-w-0 min-h-0 h-dvh overflow-hidden border-l border-border/70 bg-background shadow-none md:peer-data-[variant=inset]:ml-0 max-md:bg-[#f5f5f7]"
        style={{ marginTop: 0, marginRight: 0, borderTopLeftRadius: 0, borderTopRightRadius: 0 }}
      >
        <AppHeader {...props} />
        {/* SidebarInset renders the page's single <main> landmark; avoid nested mains. */}
        <div id="planora-main-scroll" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 md:p-6 max-md:px-3.5 max-md:pt-4">
          <div className="mx-auto w-[95.238095%] max-w-[1650px] [zoom:1.05] max-md:w-full max-md:[zoom:1]">{props.children}</div>
        </div>
      </SidebarInset>
      <MobileTabBar activeSection={props.activeSection} onNavigate={props.onNavigate} />
    </SidebarProvider>
  )
}
