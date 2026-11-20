import { Bell, ChevronRight, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { NavUser } from "@/components/nav-user"
import type { ShellProps } from "@/components/app-shell"

export function AppHeader({ user, activeSection, onRefresh, refreshing, onLogout, loggingOut }: ShellProps) {
  const title = activeSection === "companies" ? "Empresas" : activeSection === "reports" ? "Relatórios" : activeSection === "security" ? "Segurança" : activeSection === "integrations" ? "Integrações" : activeSection === "team" ? "Equipe administrativa" : activeSection === "billing" ? "Planos e assinaturas" : "Visão geral"
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border/80 bg-card px-4 md:px-6">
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
        <Button variant="outline" size="icon-sm" disabled title="Notificações em breve"
          aria-label="Notificações em breve" className="hidden shadow-none sm:inline-flex">
          <Bell className="size-4" />
        </Button>
        <Separator orientation="vertical" className="mx-1 h-4" />
        <NavUser user={user} onLogout={onLogout} loggingOut={loggingOut} />
      </div>
    </header>
  )
}
