import { useEffect, useRef, useState, type ReactNode } from "react"
import {
  Building2, ChartNoAxesCombined, ChevronDown, CircleHelp, LayoutGrid,
  LogOut, Menu, PanelLeftOpen, Plus, RefreshCcw, Search,
  Settings2, ShieldCheck, UtensilsCrossed, type LucideIcon,
} from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel,
  SidebarHeader, SidebarMenu, SidebarMenuButton,
} from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import type { AuthUser } from "@/lib/auth-client"

type Section = "overview" | "companies"
type NavigationItem = { title: string; icon: LucideIcon; section?: Section }
const groups: Array<{ title: string; items: NavigationItem[] }> = [
  { title: "PLATAFORMA", items: [
    { title: "Visão geral", icon: LayoutGrid, section: "overview" },
    { title: "Empresas", icon: Building2, section: "companies" },
  ] },
  { title: "GESTÃO", items: [
    { title: "Financeiro", icon: ChartNoAxesCombined },
    { title: "Configurações", icon: Settings2 },
  ] },
  { title: "SUPORTE", items: [{ title: "Ajuda", icon: CircleHelp }] },
]

function PlanoraMark() {
  return (
    <div className="flex size-9 items-center justify-center rounded-[11px] bg-[#121c16] text-[#c2f2d2] shadow-[0_3px_10px_-5px_rgba(8,32,18,.5)]" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" className="size-[23px]">
        <path d="M7.5 18.5V6.5l8.8-3v12z" fill="currentColor" opacity=".9" />
        <path d="M10.8 20V9l6.6-2.2V18z" fill="#75CA9B" opacity=".8" />
      </svg>
    </div>
  )
}

type NavigationProps = {
  user: AuthUser
  activeSection: Section
  onNavigate: (section: Section) => void
  onCreate: () => void
  onLogout: () => Promise<void>
  busy: boolean
  onClose?: () => void
  inputRef?: React.RefObject<HTMLInputElement | null>
}
function Navigation({ user, activeSection, onNavigate, onCreate, onLogout, busy, onClose, inputRef }: NavigationProps) {
  const [search, setSearch] = useState("")
  const alias = user.email.split("@")[0].split(/[._-]/)[0] || "Admin"
  const name = alias[0].toUpperCase() + alias.slice(1)

  return (
    <Sidebar className="h-full min-h-0 border-r border-[#e9ece9] bg-[#fcfdfc] px-3 pb-3 pt-6">
      <SidebarHeader className="mb-8 px-3">
        <div className="flex items-center gap-3">
          <PlanoraMark />
          <div className="min-w-0">
            <p className="text-[20px] font-bold leading-none tracking-[-.075em] text-[#17231b]">Planora<span className="text-[#17915d]">.</span></p>
            <p className="mt-1 text-[10px] font-medium tracking-[.09em] text-[#9AA79D]">ADMIN CONSOLE</p>
          </div>
        </div>
      </SidebarHeader>

      <div className="mb-7 px-1">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-[15px] -translate-y-1/2 text-[#96A39A]" />
          <Input ref={inputRef} aria-label="Pesquisar no menu" placeholder="Ir para..."
            value={search} onChange={event => setSearch(event.target.value)}
            className="h-9 rounded-lg border-[#e9ece9] bg-white pl-9 pr-10 text-[12px] shadow-none focus-visible:border-[#a5d5b8] focus-visible:ring-[#d9f0e0]" />
          <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-[#edf1ed] px-1.5 py-0.5 text-[10px] text-[#97A39A]">⌘K</kbd>
        </div>
      </div>

      <SidebarContent className="space-y-6 px-1" aria-label="Navegação">
        {groups.map(group => {
          const items = group.items.filter(item => item.title.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")))
          if (!items.length) return null
          return <SidebarGroup key={group.title}>
            <SidebarGroupLabel className="mb-2 px-3 text-[10px] font-semibold tracking-[.13em] text-[#A1ADA4]">{group.title}</SidebarGroupLabel>
            <SidebarMenu>
              {items.map(item => {
                const Icon = item.icon
                const selected = activeSection === item.section
                return (
                  <SidebarMenuButton
                    key={item.title} isActive={selected} disabled={!item.section}
                    aria-current={selected ? "page" : undefined}
                    onClick={() => {
                      if (!item.section) return
                      onNavigate(item.section)
                      onClose?.()
                    }}
                    className={cn(
                      "h-10 gap-3 rounded-[10px] px-3 text-[12px] font-semibold shadow-none",
                      selected ? "bg-[#E5F4E9] text-[#13784F] hover:bg-[#D9EEE0] hover:text-[#126B46]" :
                        "text-[#65746A] hover:bg-[#F0F4F1] hover:text-[#25352A]",
                      !item.section && "text-[#ABB6AD]",
                    )}
                  >
                    <Icon className="size-[17px]" strokeWidth={1.75} />
                    <span className="min-w-0 flex-1 truncate">{item.title}</span>
                    {!item.section && <span className="text-[9px] font-normal text-[#BAC3BB]">Em breve</span>}
                  </SidebarMenuButton>
                )
              })}
            </SidebarMenu>
          </SidebarGroup>
        })}
        {groups.every(group => group.items.every(item => !item.title.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")))) &&
          <p className="px-3 text-xs text-muted-foreground">Nenhuma página encontrada.</p>}
      </SidebarContent>

      <SidebarFooter className="mt-4">
        <div className="rounded-xl border border-[#e7eee8] bg-white p-3">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-[#EDF7F0] text-[#148252]">
              <UtensilsCrossed className="size-4" strokeWidth={1.7} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#26362B]">Planora Food</p>
              <p className="mt-0.5 text-[10px] text-[#A0ADA2]">Plataforma atual</p>
            </div>
            <span className="size-1.5 rounded-full bg-[#24A86F]" />
          </div>
          <Button onClick={() => { onCreate(); onClose?.() }}
            variant="outline" size="sm"
            className="h-8 w-full rounded-lg border-[#E0EBE3] bg-[#FAFDFB] text-[11px] font-semibold text-[#14764E] shadow-none hover:bg-[#EDF7F0] hover:text-[#14764E]">
            <Plus className="size-3.5" /> Nova empresa
          </Button>
        </div>
        <Separator className="my-4 bg-[#EBEFEC]" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="h-auto w-full justify-start rounded-xl px-2 py-2 hover:bg-[#F1F5F2]">
              <Avatar className="size-8">
                <AvatarFallback className="bg-[#E4F1E9] text-[#23754B]">{name.slice(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1 text-left">
                <p className="truncate text-xs font-semibold text-[#29392E]">{name}</p>
                <p className="mt-0.5 text-[10px] text-[#A2ADA4]">Superadmin</p>
              </div>
              <ChevronDown className="size-3.5 text-[#9BA79D]" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="top" className="w-56">
            <DropdownMenuLabel className="space-y-1">
              <p className="text-xs">{name}</p>
              <p className="truncate text-[11px] font-normal text-muted-foreground">{user.email}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={busy} onSelect={() => { void onLogout() }}>
              <LogOut className="size-4" /> {busy ? "Saindo..." : "Sair da conta"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarFooter>
    </Sidebar>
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
  const menuInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        if (window.matchMedia("(min-width: 768px)").matches) menuInput.current?.focus()
        else setMobileOpen(true)
      }
    }
    window.addEventListener("keydown", shortcut)
    return () => window.removeEventListener("keydown", shortcut)
  }, [])

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-white text-[#17241B]">
      <aside className="hidden h-dvh w-[252px] shrink-0 md:block">
        <Navigation user={user} activeSection={activeSection} onNavigate={onNavigate}
          onCreate={onCreate} onLogout={onLogout} busy={loggingOut} inputRef={menuInput} />
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent className="w-[275px] p-0">
          <SheetTitle className="sr-only">Navegação da Planora</SheetTitle>
          <SheetDescription className="sr-only">Escolha uma seção do Superadmin.</SheetDescription>
          <Navigation user={user} activeSection={activeSection} onNavigate={onNavigate}
            onCreate={onCreate} onLogout={onLogout} busy={loggingOut} onClose={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="z-20 flex h-[66px] shrink-0 items-center justify-between border-b border-[#EEF0EE] bg-white px-5 sm:px-8 xl:px-10">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon-sm" className="md:hidden" onClick={() => setMobileOpen(true)} aria-label="Abrir menu"><Menu className="size-5" /></Button>
            <div className="hidden size-8 items-center justify-center rounded-lg border border-[#E9EFEB] bg-[#FAFCFA] text-[#426E52] sm:flex">
              <PanelLeftOpen className="size-[15px]" />
            </div>
            <div>
              <p className="text-xs font-semibold tracking-[-.01em]">Workspace</p>
              <p className="mt-0.5 text-[10px] text-[#A0ACA3]">Administração da Planora</p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <Badge variant="outline" className="hidden gap-1.5 border-[#E0EBE3] bg-[#F7FBF8] px-2.5 text-[10px] text-[#52715A] sm:inline-flex">
              <ShieldCheck className="size-3" /> Acesso Superadmin
            </Badge>
            <Button size="icon" variant="outline" aria-label="Atualizar dados" title="Atualizar dados"
              onClick={onRefresh} disabled={refreshing} className="size-9 rounded-lg border-[#E6ECE7] shadow-none">
              <RefreshCcw className={cn("size-4 text-[#617369]", refreshing && "animate-spin")} />
            </Button>
            <Separator orientation="vertical" className="mx-1 h-6 bg-[#E9EFEB]" />
            <Avatar className="size-8 border border-[#E7EEE8]">
              <AvatarFallback>{user.email.slice(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>
          </div>
        </header>
        <main id="planora-main-scroll" className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-white">
          <div className="mx-auto w-full max-w-[1560px] px-5 pb-12 pt-9 sm:px-8 xl:px-11">
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}
