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
    <>
    <header className="sticky top-0 z-30 hidden h-14 md:flex shrink-0 items-center justify-between gap-3 border-b border-border/80 bg-card px-4 md:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <SidebarTrigger aria-label="Recolher ou expandir navegação" className="-ml-1 size-8 rounded-md" />
        <Separator orientation="vertical" className="h-4" />
        <div className="flex min-w-0 items-center gap-2 text-[13px]">
          <span className="hidden text-muted-foreground sm:inline">Superadmin</span>
          <ChevronRight className="hidden size-3.5 text-muted-foreground sm:inline" />
          <span className="truncate font-medium">{title}</span>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button variant="outline" size="icon-sm" onClick={onRefresh} disabled={refreshing}
          title="Atualizar dados" aria-label="Atualizar dados" className="shadow-none">
          <RefreshCw className={refreshing ? "size-4 animate-spin" : "size-4"} />
        </Button>
        <NotificationCenter user={user} onNavigate={onNavigate} onOpenCompany={onOpenCompany} />
        <Separator orientation="vertical" className="mx-1 h-4" />
        <NavUser user={user} onLogout={onLogout} loggingOut={loggingOut} />
      </div>
    </header>
    <header data-planora-ios-header className="relative z-30 flex h-[66px] shrink-0 items-center justify-between gap-3 border-b border-white/70 bg-[#f5f5f7]/85 px-3.5 backdrop-blur-xl md:hidden">
      <div className="flex min-w-0 items-center gap-2.5">
        <SidebarTrigger aria-label="Recolher ou expandir navegação" className="size-10 shrink-0 rounded-full border border-[#e7e7ec] bg-white/90 shadow-[0_1px_3px_rgba(0,0,0,.04)]" />
        <div className="min-w-0">
          <p className="text-[12px] font-semibold tracking-[-.03em] text-[#137a4c]">Planora</p>
          <p className="truncate text-[17px] font-semibold tracking-[-.035em] text-[#1c1c1e]">{title}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button variant="ghost" size="icon" onClick={onRefresh} disabled={refreshing}
          title="Atualizar dados" aria-label="Atualizar dados"
          className="size-10 rounded-full text-[#343439] hover:bg-white/90">
          <RefreshCw className={refreshing ? "size-[18px] animate-spin" : "size-[18px]"} />
        </Button>
        <NotificationCenter user={user} onNavigate={onNavigate} onOpenCompany={onOpenCompany} />
        <NavUser user={user} onLogout={onLogout} loggingOut={loggingOut} />
      </div>
    </header>
    </>
  )
}
