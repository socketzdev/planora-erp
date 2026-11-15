import { useEffect, useRef, useState, type ReactNode } from "react"
import {
  ArrowUpRight, BarChart3, Building2, ChevronDown, CircleHelp, Command,
  LayoutDashboard, LogOut, Menu, RefreshCw, Search, Settings2,
  Wallet,
  type LucideIcon,
} from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import {
  Sidebar, SidebarHeader, SidebarContent, SidebarGroup, SidebarGroupLabel,
  SidebarMenu, SidebarMenuButton, SidebarFooter,
} from "@/components/ui/sidebar"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import type { AuthUser } from "@/lib/auth-client"

type Section = "overview" | "companies"
type NavLink = { label: string; icon: LucideIcon; section?: Section }
const sections: Array<{ title: string; items: NavLink[] }> = [
  {
    title: "ESPAÇO DE TRABALHO", items: [
      { label: "Visão geral", icon: LayoutDashboard, section: "overview" },
      { label: "Empresas", icon: Building2, section: "companies" },
    ],
  },
  {
    title: "GERENCIAMENTO", items: [
      { label: "Financeiro", icon: Wallet },
      { label: "Relatórios", icon: BarChart3 },
    ],
  },
  {
    title: "PREFERÊNCIAS", items: [
      { label: "Configurações", icon: Settings2 },
      { label: "Central de ajuda", icon: CircleHelp },
    ],
  },
]

function PlanoraLogo() {
  return (
    <div className="flex items-center gap-2.5" aria-label="Planora">
      <div className="relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[11px] bg-gradient-to-br from-[#0a754f] via-[#058759] to-[#4ebc88] shadow-[0_4px_12px_rgba(5,107,70,.16)]">
        <span className="absolute left-[12px] top-[8px] h-[18px] w-[7px] -skew-y-[34deg] rounded-[2px] bg-[#e6fff0]" />
        <span className="absolute left-[20px] top-[11px] h-[18px] w-[7px] -skew-y-[34deg] rounded-[2px] bg-[#95e9b9]" />
      </div>
      <span className="text-[21px] font-bold tracking-[-.075em] text-[#152119]">
        Planora<span className="text-[#058959]">.</span>
      </span>
    </div>
  )
}

type NavProps = {
  activeSection: Section
  onNavigate: (section: Section) => void
  closeMobile?: () => void
  searchRef?: React.RefObject<HTMLInputElement | null>
}
function SidebarBody({ activeSection, onNavigate, closeMobile, searchRef }: NavProps) {
  const [query, setQuery] = useState("")
  const filter = query.trim().toLocaleLowerCase("pt-BR")
  return (
    <Sidebar className="px-3 pb-5 pt-6">
      <SidebarHeader className="mb-8 flex items-center px-3">
        <PlanoraLogo />
      </SidebarHeader>
      <div className="relative mb-7 shrink-0 px-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8b978f]" />
        <Input ref={searchRef} value={query} onChange={event => setQuery(event.target.value)}
          placeholder="Pesquisar no menu" aria-label="Pesquisar no menu"
          className="h-10 rounded-xl border-[#e7ebe7] bg-[#f8f9f8] pl-9 pr-10 text-xs shadow-none placeholder:text-[#a6ada7] focus-visible:border-emerald-300 focus-visible:ring-emerald-200/60" />
        <Command className="pointer-events-none absolute right-3 top-1/2 size-3.5 -translate-y-1/2 text-[#a0aaa2]" aria-hidden="true" />
      </div>

      <SidebarContent className="space-y-7 px-1" aria-label="Navegação do Superadmin">
        {sections.map(group => {
          const items = group.items.filter(item => item.label.toLocaleLowerCase("pt-BR").includes(filter))
          if (!items.length) return null
          return (
            <SidebarGroup key={group.title}>
              <SidebarGroupLabel className="mb-2 font-semibold tracking-[.115em] text-[#a2aaa4]">
                {group.title}
              </SidebarGroupLabel>
              <SidebarMenu>
                {items.map(item => {
                  const Icon = item.icon
                  const selected = activeSection === item.section
                  return (
                    <SidebarMenuButton key={item.label} disabled={!item.section} isActive={selected}
                      aria-current={selected ? "page" : undefined}
                      onClick={() => {
                        if (!item.section) return
                        onNavigate(item.section)
                        closeMobile?.()
                      }}
                      className={cn(!item.section && "text-[#b2bcb4]")}
                    >
                      <Icon className={cn("size-[18px] shrink-0", selected && "text-white")} strokeWidth={1.8} />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {!item.section && <span className="text-[9px] font-normal text-[#b4beb5]">Em breve</span>}
                    </SidebarMenuButton>
                  )
                })}
              </SidebarMenu>
            </SidebarGroup>
          )
        })}
        {!sections.some(group => group.items.some(item => item.label.toLocaleLowerCase("pt-BR").includes(filter))) &&
          <p className="px-3 text-xs text-muted-foreground">Nenhuma página encontrada.</p>}
      </SidebarContent>

      <SidebarFooter className="mt-4 border-t border-[#f0f2f0] px-2 pt-4">
        <div className="flex items-center justify-between text-[11px] text-[#99a59c]">
          <span>© {new Date().getFullYear()} Planora</span>
          <span>Superadmin</span>
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}

export function DashboardShell({
  user, activeSection, onNavigate, onRefresh, refreshing, onLogout, loggingOut, children,
}: {
  user: AuthUser
  activeSection: Section
  onNavigate: (section: Section) => void
  onRefresh: () => void
  refreshing: boolean
  onLogout: () => Promise<void>
  loggingOut: boolean
  children: ReactNode
}) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const name = user.email.split("@")[0].split(/[._-]/)[0] || "Admin"
  const displayName = name[0].toLocaleUpperCase("pt-BR") + name.slice(1)
  const initials = displayName.slice(0, 2).toLocaleUpperCase("pt-BR")

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        if (window.matchMedia("(min-width: 768px)").matches) searchRef.current?.focus()
        else setMobileOpen(true)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#f6f8f7] text-[#1b2720] antialiased">
      <aside className="hidden h-dvh w-[238px] shrink-0 border-r border-[#ecf0ed] md:block">
        <SidebarBody activeSection={activeSection} onNavigate={onNavigate} searchRef={searchRef} />
      </aside>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent className="p-0">
          <SheetTitle className="sr-only">Menu do Superadmin</SheetTitle>
          <SheetDescription className="sr-only">Navegação da plataforma Planora.</SheetDescription>
          <SidebarBody activeSection={activeSection} onNavigate={onNavigate}
            closeMobile={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="z-20 flex h-[64px] shrink-0 items-center justify-between border-b border-[#edf0ed] bg-white px-5 sm:px-7 lg:px-9">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon-sm" className="rounded-lg md:hidden" aria-label="Abrir menu"
              onClick={() => setMobileOpen(true)}><Menu className="size-5" /></Button>
            <div className="flex items-center gap-3">
              <div className="hidden size-8 items-center justify-center rounded-[10px] border border-[#e6ece7] bg-[#f8faf8] text-[#0a7c51] sm:flex">
                <LayoutDashboard className="size-[17px]" strokeWidth={1.8} />
              </div>
              <div>
                <div className="text-[13px] font-semibold tracking-[-.02em]">Workspace</div>
                <div className="hidden text-[10px] text-[#9ba69e] sm:block">Administração global</div>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <Badge variant="success" className="hidden gap-2 bg-[#f3fbf5] sm:inline-flex">
              <span className="size-1.5 rounded-full bg-[#19a66e]" />
              Área administrativa
            </Badge>
            <Button variant="outline" size="icon" title="Atualizar dados" aria-label="Atualizar dados"
              disabled={refreshing} onClick={onRefresh}
              className="size-9 rounded-xl border-[#e6ebe6] bg-white shadow-none hover:bg-[#f6f9f6]">
              <RefreshCw className={cn("size-4", refreshing && "animate-spin")} />
            </Button>
            <Separator orientation="vertical" className="mx-1 h-6 bg-[#e9edeb]" />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-auto gap-2 rounded-xl px-1.5 py-1 text-left hover:bg-[#f6f8f6]">
                  <Avatar className="size-9 border-2 border-white shadow-sm">
                    <AvatarFallback>{initials}</AvatarFallback>
                  </Avatar>
                  <div className="hidden min-w-0 leading-tight sm:block">
                    <p className="max-w-24 truncate text-xs font-semibold">{displayName}</p>
                    <p className="mt-1 text-[10px] font-normal text-[#97a299]">Superadmin</p>
                  </div>
                  <ChevronDown className="ml-1 hidden size-3.5 text-[#8c978d] sm:block" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-[250px]">
                <DropdownMenuLabel className="space-y-1">
                  <span className="block text-[13px]">{displayName}</span>
                  <span className="block truncate text-[11px] font-normal text-[#89968c]">{user.email}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => onNavigate("companies")}>
                  <Building2 /> Ver empresas <ArrowUpRight className="ml-auto opacity-50" />
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={loggingOut} onSelect={() => { void onLogout() }} className="text-rose-600 focus:bg-rose-50 focus:text-rose-600">
                  <LogOut /> {loggingOut ? "Saindo..." : "Sair da conta"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main id="planora-main-scroll" className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#f6f8f7]">
          <div className="mx-auto w-full max-w-[1700px] px-5 py-6 sm:px-7 sm:py-7 lg:px-9 xl:px-10">
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}
