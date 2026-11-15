import { useEffect, useRef, useState, type ReactNode } from "react"
import {
  ArrowUpRight, BarChart3, Building2, ChevronDown, CircleHelp, Command,
  LayoutDashboard, LogOut, Menu, Plus, RefreshCw, Search, Settings2,
  Store, Wallet,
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
  onCreate: () => void
  closeMobile?: () => void
  searchRef?: React.RefObject<HTMLInputElement | null>
}
function SidebarBody({ activeSection, onNavigate, onCreate, closeMobile, searchRef }: NavProps) {
  const [query, setQuery] = useState("")
  const filter = query.trim().toLocaleLowerCase("pt-BR")
  return (
    <div className="flex h-full min-h-0 flex-col bg-white px-4 pb-4 pt-5">
      <div className="mb-7 flex shrink-0 items-center px-2">
        <PlanoraLogo />
      </div>
      <div className="relative mb-6 shrink-0">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8b978f]" />
        <Input ref={searchRef} value={query} onChange={event => setQuery(event.target.value)}
          placeholder="Pesquisar no menu" aria-label="Pesquisar no menu"
          className="h-10 rounded-xl border-[#e7ebe7] bg-[#f8f9f8] pl-9 pr-10 text-xs shadow-none placeholder:text-[#a6ada7] focus-visible:border-emerald-300 focus-visible:ring-emerald-200/60" />
        <Command className="pointer-events-none absolute right-3 top-1/2 size-3.5 -translate-y-1/2 text-[#a0aaa2]" aria-hidden="true" />
      </div>

      <nav className="min-h-0 flex-1 space-y-6 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Navegação do Superadmin">
        {sections.map(group => {
          const items = group.items.filter(item => item.label.toLocaleLowerCase("pt-BR").includes(filter))
          if (!items.length) return null
          return (
            <div key={group.title}>
              <p className="mb-2 px-3 text-[10px] font-semibold tracking-[.115em] text-[#a2aaa4]">
                {group.title}
              </p>
              <div className="space-y-1">
                {items.map(item => {
                  const Icon = item.icon
                  const selected = activeSection === item.section
                  return (
                    <button key={item.label} type="button" disabled={!item.section}
                      aria-current={selected ? "page" : undefined}
                      onClick={() => {
                        if (!item.section) return
                        onNavigate(item.section)
                        closeMobile?.()
                      }}
                      className={cn(
                        "flex h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-emerald-300",
                        selected
                          ? "bg-[#18231d] text-white shadow-[0_4px_9px_rgba(18,31,23,.13)]"
                          : item.section
                            ? "text-[#5e6b62] hover:bg-[#f5f7f5] hover:text-[#1a281e]"
                            : "cursor-not-allowed text-[#b2bcb4]",
                      )}
                    >
                      <Icon className={cn("size-[18px] shrink-0", selected && "text-white")} strokeWidth={1.8} />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {!item.section && <span className="text-[9px] font-normal text-[#b4beb5]">Em breve</span>}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
        {!sections.some(group => group.items.some(item => item.label.toLocaleLowerCase("pt-BR").includes(filter))) &&
          <p className="px-3 text-xs text-muted-foreground">Nenhuma página encontrada.</p>}
      </nav>

      <div className="mt-4 shrink-0">
        <div className="overflow-hidden rounded-2xl border border-[#e4f0e7] bg-gradient-to-br from-[#edf9f0] via-[#f8fcf9] to-white p-4">
          <div className="flex items-center justify-between">
            <div className="flex size-9 items-center justify-center rounded-xl border border-[#d7ebdd] bg-white text-[#058052] shadow-sm">
              <Store className="size-[18px]" />
            </div>
            <Badge variant="success" className="bg-white/70">Planora Food</Badge>
          </div>
          <p className="mt-3 text-[13px] font-semibold tracking-[-.025em]">Sua próxima empresa.</p>
          <p className="mt-1 text-[11px] leading-[1.55] text-[#7c8b81]">Cadastre um novo negócio em poucos passos.</p>
          <Button onClick={() => { onCreate(); closeMobile?.() }}
            className="mt-3.5 h-8 w-full rounded-lg bg-[#087950] text-[11px] text-white shadow-none hover:bg-[#066440]">
            <Plus className="size-3.5" /> Criar empresa
          </Button>
        </div>
        <Separator className="my-4 bg-[#edf0ed]" />
        <div className="flex items-center justify-between px-2 text-[10px] text-[#a3aea6]">
          <span>© {new Date().getFullYear()} Planora</span>
          <span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-[#16a46d]" /> Superadmin</span>
        </div>
      </div>
    </div>
  )
}

export function DashboardShell({
  user, activeSection, onNavigate, onCreate, onRefresh, refreshing, onLogout, loggingOut, children,
}: {
  user: AuthUser
  activeSection: Section
  onNavigate: (section: Section) => void
  onCreate: () => void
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
    <div className="flex h-dvh w-full overflow-hidden bg-[#fafbfa] text-[#1b2720] antialiased">
      <aside className="hidden h-dvh w-[250px] shrink-0 border-r border-[#e9eeea] md:block">
        <SidebarBody activeSection={activeSection} onNavigate={onNavigate} onCreate={onCreate} searchRef={searchRef} />
      </aside>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent className="p-0">
          <SheetTitle className="sr-only">Menu do Superadmin</SheetTitle>
          <SheetDescription className="sr-only">Navegação da plataforma Planora.</SheetDescription>
          <SidebarBody activeSection={activeSection} onNavigate={onNavigate}
            onCreate={onCreate} closeMobile={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="z-20 flex h-[70px] shrink-0 items-center justify-between border-b border-[#edf0ed] bg-white px-5 sm:px-7 lg:px-9">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon-sm" className="rounded-lg md:hidden" aria-label="Abrir menu"
              onClick={() => setMobileOpen(true)}><Menu className="size-5" /></Button>
            <div className="flex items-center gap-3">
              <div className="hidden size-9 items-center justify-center rounded-[11px] border border-[#e6ece7] bg-[#f8faf8] text-[#0a7c51] sm:flex">
                <LayoutDashboard className="size-[17px]" strokeWidth={1.8} />
              </div>
              <div>
                <div className="text-[13px] font-semibold tracking-[-.02em]">Visão geral</div>
                <div className="hidden text-[10px] text-[#9ba69e] sm:block">Painel da plataforma</div>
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
        <main id="planora-main-scroll" className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#fafbfa]">
          <div className="mx-auto w-full max-w-[1700px] px-5 py-7 sm:px-7 sm:py-9 lg:px-9 xl:px-11">
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}
