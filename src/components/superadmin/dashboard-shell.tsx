import { useEffect, useRef, useState, type ReactNode, type CSSProperties } from "react"
import {
  Building2, ChartNoAxesCombined, ChevronDown, CircleHelp,
  CirclePlus, LayoutDashboard, LogOut, RefreshCw, Search, Settings2,
  type LucideIcon,
} from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel,
  SidebarHeader, SidebarInset, SidebarInput, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarProvider, SidebarRail, SidebarTrigger, useSidebar,
} from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"
import { cn } from "@/lib/utils"
import type { AuthUser } from "@/lib/auth-client"

type Section = "overview" | "companies"
type Link = { title: string; icon: LucideIcon; section?: Section }

const sections: { label: string; links: Link[] }[] = [
  { label: "Gerenciamento", links: [
    { title: "Visão geral", icon: LayoutDashboard, section: "overview" },
    { title: "Empresas", icon: Building2, section: "companies" },
    { title: "Financeiro", icon: ChartNoAxesCombined },
  ] },
  { label: "Plataforma", links: [
    { title: "Configurações", icon: Settings2 },
    { title: "Ajuda e suporte", icon: CircleHelp },
  ] },
]

type ShellProps = {
  user: AuthUser
  activeSection: Section
  onNavigate: (section: Section) => void
  onCreate: () => void
  showCreateButton?: boolean
  onRefresh: () => void
  refreshing: boolean
  onLogout: () => Promise<void>
  loggingOut: boolean
  children: ReactNode
}

function Brand() {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-[#14251B] text-[#B3F1C8]">
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true" fill="none">
          <path fill="currentColor" d="M7 5.5 16 3v13l-9 4V5.5Z" />
          <path fill="#68C48D" d="m11 10 7-3v12l-7 2.5V10Z" />
        </svg>
      </span>
      <div className="min-w-0 group-data-[collapsible=icon]:hidden">
        <div className="truncate text-[16px] font-bold leading-none tracking-[-.055em]">Planora<span className="text-emerald-600">.</span></div>
        <div className="mt-1 text-[10px] font-medium text-muted-foreground">Superadmin</div>
      </div>
    </div>
  )
}

function AccountDropdown({ user, onLogout, loggingOut }: Pick<ShellProps, "user" | "onLogout" | "loggingOut">) {
  const prefix = user.email.split("@")[0] || "Admin"
  const name = prefix.charAt(0).toLocaleUpperCase("pt-BR") + prefix.slice(1)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton size="lg" className="h-11 rounded-lg hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent">
          <Avatar className="size-8 rounded-lg">
            <AvatarFallback className="rounded-lg bg-[#E7F4EA] text-[11px] font-semibold text-[#147348]">
              {name.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <span className="min-w-0 flex-1 text-left group-data-[collapsible=icon]:hidden">
            <span className="block truncate text-[13px] font-semibold">{name}</span>
            <span className="block truncate text-[12px] text-muted-foreground">Superadmin</span>
          </span>
          <ChevronDown className="ml-auto size-3.5 text-muted-foreground group-data-[collapsible=icon]:hidden" />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-[220px]">
        <DropdownMenuLabel className="space-y-1">
          <span className="block text-xs font-semibold">{name}</span>
          <span className="block truncate text-[11px] font-normal text-muted-foreground">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={loggingOut} onSelect={() => { void onLogout() }}>
          <LogOut /> {loggingOut ? "Saindo..." : "Sair da conta"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function AppSidebar(props: ShellProps) {
  const { activeSection, onNavigate, onCreate, user, onLogout, loggingOut } = props
  const { setOpen, setOpenMobile, isMobile } = useSidebar()
  const searchRef = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState("")

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        if (isMobile) setOpenMobile(true)
        else setOpen(true)
        requestAnimationFrame(() => searchRef.current?.focus())
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isMobile, setOpen, setOpenMobile])

  function navigate(section: Section) {
    onNavigate(section)
    if (isMobile) setOpenMobile(false)
  }

  return (
    <Sidebar collapsible="icon" variant="sidebar" className="border-r border-sidebar-border">
      <SidebarHeader className="gap-4 px-2.5 pb-2 pt-4">
        <div className="px-1.5"><Brand /></div>
        <div className="relative group-data-[collapsible=icon]:hidden">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <SidebarInput ref={searchRef} value={search} onChange={event => setSearch(event.target.value)} placeholder="Pesquisar no menu" aria-label="Pesquisar no menu"
            className="h-9 rounded-lg border-sidebar-border bg-background pl-8 pr-10 text-[12px]" />
          <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border px-1 text-[9px] text-muted-foreground">⌘K</kbd>
        </div>
      </SidebarHeader>
      <SidebarContent className="gap-1 px-1">
        {sections.map(group => { const links = group.links.filter(item => item.title.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR"))); if (!links.length) return null; return (
          <SidebarGroup className="px-1 py-2" key={group.label}>
            <SidebarGroupLabel className="h-8 px-2 text-[12px] font-medium text-muted-foreground">{group.label}</SidebarGroupLabel>
            <SidebarMenu className="gap-0.5">
              {links.map(item => {
                const Icon = item.icon
                const selected = item.section === activeSection
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      tooltip={item.title}
                      isActive={selected}
                      disabled={!item.section}
                      onClick={() => { if (item.section) navigate(item.section) }}
                      className={cn(
                        "h-9 rounded-lg px-2.5 text-[13px] transition-colors",
                        selected && "bg-sidebar-accent font-semibold text-sidebar-accent-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                        !item.section && "opacity-45",
                      )}
                    >
                      <Icon className="size-[16px]" strokeWidth={1.8} />
                      <span>{item.title}</span>
                      {!item.section && <span className="ml-auto text-[9px] text-muted-foreground group-data-[collapsible=icon]:hidden">Em breve</span>}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroup>
        )})}
      </SidebarContent>
      <SidebarFooter className="gap-2 border-t border-sidebar-border px-2.5 py-2.5">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Nova empresa" onClick={() => { onCreate(); if (isMobile) setOpenMobile(false) }}
              className="h-9 rounded-lg text-primary hover:bg-sidebar-accent hover:text-sidebar-accent-foreground">
              <CirclePlus className="size-4" />
              <span className="text-[13px] font-medium">Nova empresa</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem><AccountDropdown user={user} onLogout={onLogout} loggingOut={loggingOut} /></SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

export function DashboardShell(props: ShellProps) {
  const { onRefresh, refreshing, onCreate, showCreateButton = true, children } = props

  return (
    <SidebarProvider defaultOpen style={{ "--sidebar-width": "14.5rem", "--sidebar-width-icon": "3rem" } as CSSProperties}
      className="h-dvh min-h-0 overflow-hidden bg-background text-foreground">
      <AppSidebar {...props} />
      <SidebarInset className="min-w-0 min-h-0 h-dvh overflow-hidden bg-background">
        <header className="flex h-[56px] shrink-0 items-center justify-between border-b border-border bg-background px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <SidebarTrigger className="-ml-1 size-8 rounded-lg text-muted-foreground hover:bg-muted" aria-label="Recolher ou expandir menu" />
            <Separator orientation="vertical" className="mx-0.5 h-4 bg-[#E8ECE8]" />
            <span className="text-[13px] font-semibold text-foreground">Visão geral</span>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="hidden border-[#E4EEE6] bg-[#F7FBF8] px-2 text-[10px] font-medium text-[#497D58] sm:inline-flex">
              <span className="size-1.5 rounded-full bg-[#2AAB70]" /> Planora Food
            </Badge>
            <Button variant="outline" size="icon-sm" onClick={onRefresh} disabled={refreshing} title="Atualizar dados"
              aria-label="Atualizar dados" className="size-8 rounded-lg border-[#E5EAE5] shadow-none">
              <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
            </Button>
            {showCreateButton && (
              <Button size="sm" onClick={onCreate}
                className="h-8 rounded-lg bg-[#157F50] px-3 text-[11px] text-white shadow-none hover:bg-[#0C6941]">
                <CirclePlus className="size-3.5" /> Nova empresa
              </Button>
            )}
          </div>
        </header>
        <div id="planora-main-scroll" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto w-full max-w-[1560px] px-4 pb-9 pt-7 sm:px-6 lg:px-8">
            {children}
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
