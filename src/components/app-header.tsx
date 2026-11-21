import { ChevronRight, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { NavUser } from "@/components/nav-user"
import { NotificationCenter } from "@/components/notification-center"
import type { ShellProps } from "@/components/app-shell"

export function AppHeader({ user, activeSection, onNavigate, onOpenCompany, onRefresh, refreshing, onLogout, loggingOut }: ShellProps) {
  const title = activeSection === "companies" ? "Empresas" : activeSection === "reports" ? "Relatórios" : activeSection === "security" ? "Segurança" : activeSection === "integrations" ? "Integrações" : activeSection === "team" ? "Equipe administrativa" : activeSection === "billing" ? "Financeiro" : "Visão geral"
  return (
    <header data-planora-ios-header="true" className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border/80 bg-card px-4 md:px-6 max-md:border-white/70 max-md:bg-[#f5f5f7]/85 max-md:px-3.5 max-md:backdrop-blur-xl">
      <div className="flex min-w-0 items-center gap-3 max-md:flex-1 max-md:gap-2">
        <SidebarTrigger aria-label="Recolher ou expandir navegação" className="-ml-1 size-8 rounded-md max-md:ml-0 max-md:size-10 max-md:rounded-full max-md:border max-md:border-[#e7e7ec] max-md:bg-white/90" />
        <Separator orientation="vertical" className="h-4 max-md:hidden" />
        <div className="flex min-w-0 items-center gap-2 text-[13px] max-md:block max-md:flex-1">
          <span className="hidden text-muted-foreground md:inline">Superadmin</span>
          <span data-planora-header-brand="true" className="block text-[12px] font-semibold text-[#137a4c] md:hidden">Planora</span>
          <ChevronRight className="hidden size-3.5 text-muted-foreground md:inline" />
          <span data-planora-header-title="true" className="truncate font-medium max-md:block max-md:min-w-0 max-md:text-[17px] max-md:font-semibold max-md:tracking-[-.035em] max-md:text-[#1c1c1e]">{title}</span>
        </div>
      </div>
      <div data-planora-header-actions="true" className="flex shrink-0 items-center gap-2 max-md:gap-1">
        <Button variant="outline" size="icon-sm" onClick={onRefresh} disabled={refreshing}
          title="Atualizar dados" aria-label="Atualizar dados" className="shadow-none max-md:size-11 max-md:rounded-full max-md:border-[#e7e7ec] max-md:bg-white/90 max-md:hover:bg-white">
          <RefreshCw className={refreshing ? "size-4 animate-spin" : "size-4"} />
        </Button>
        <NotificationCenter user={user} onNavigate={onNavigate} onOpenCompany={onOpenCompany} />
        <Separator orientation="vertical" className="mx-1 h-4 max-md:hidden" />
        <NavUser user={user} onLogout={onLogout} loggingOut={loggingOut} />
      </div>
    </header>
  )
}
