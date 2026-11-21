import { useEffect, useRef, useState } from "react"
import { HelpCircle, Keyboard, Plus, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup,
  SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarRail, useSidebar,
} from "@/components/ui/sidebar"
import { NavGroup } from "@/components/nav-group"
import { navGroups } from "@/components/app-shared"
import type { ShellProps, Section } from "@/components/app-shell"

const SIDEBAR_CARD_DISMISSED_KEY = "planora.superadmin.sidebar-card.dismissed"

function PlanoraMark() {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-[#0b774c] text-white shadow-sm">
      <svg viewBox="0 0 24 24" className="size-[21px]" aria-hidden="true" fill="none">
        <path d="M6.8 19V5.6L15 3.1v13.6L6.8 19Z" fill="currentColor" />
        <path d="m11.7 20 6.2-2.8V6.4l-6.2 2.4V20Z" fill="#a5edc0" />
      </svg>
    </span>
  )
}

export function AppSidebar({ user, activeSection, onNavigate, onCreate }: ShellProps) {
  const { isMobile, setOpenMobile, setOpen } = useSidebar()
  const [searchVisible, setSearchVisible] = useState(false)
  const sidebarCardKey = SIDEBAR_CARD_DISMISSED_KEY + "." + user.id
  const [showSidebarCard, setShowSidebarCard] = useState(() => {
    try {
      return window.localStorage.getItem(sidebarCardKey) !== "1"
    } catch {
      return true
    }
  })
  const [search, setSearch] = useState("")
  const searchRef = useRef<HTMLInputElement>(null)

  function dismissSidebarCard() {
    setShowSidebarCard(false)
    try {
      window.localStorage.setItem(sidebarCardKey, "1")
    } catch {
      // Card still closes when browser storage is unavailable.
    }
  }

  function openSearch() {
    if (isMobile) setOpenMobile(true)
    else setOpen(true)
    setSearchVisible(true)
    requestAnimationFrame(() => searchRef.current?.focus())
  }

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        const target = event.target
        if (document.querySelector('[role="dialog"][data-state="open"]')) return
        if (target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return
        event.preventDefault()
        if (isMobile) setOpenMobile(true)
        else setOpen(true)
        setSearchVisible(true)
        requestAnimationFrame(() => searchRef.current?.focus())
      }
    }
    window.addEventListener("keydown", listener)
    return () => window.removeEventListener("keydown", listener)
  }, [isMobile, setOpen, setOpenMobile])

  function navigate(section: Section) {
    onNavigate(section)
    if (isMobile) setOpenMobile(false)
  }

  function createCompany() {
    if (user.platformRole === 'viewer') return
    onCreate()
    if (isMobile) setOpenMobile(false)
  }

  const query = search.trim().toLocaleLowerCase("pt-BR")
  const found = navGroups.some(group =>
    group.items.some(item =>
      item.title.toLocaleLowerCase("pt-BR").includes(query) ||
      item.subItems?.some(sub => sub.title.toLocaleLowerCase("pt-BR").includes(query))
    )
  )

  return (
    <Sidebar collapsible="icon" variant="inset" className="border-r border-sidebar-border/70">
      <SidebarHeader className="gap-2 pb-1 pt-3">
        <div className="flex items-center justify-between px-1 md:hidden">
          <span className="text-[19px] font-semibold tracking-tight text-[#1c1c1e]">Mais</span>
          <Button type="button" variant="ghost" size="icon"
            onClick={() => setOpenMobile(false)} aria-label="Fechar menu"
            className="size-11 rounded-full bg-white text-[#55555c] hover:bg-[#eaeaee]">
            <X className="size-5" aria-hidden="true" />
          </Button>
        </div>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" tooltip="Planora" onClick={() => navigate("overview")} className="h-11 gap-2.5 rounded-lg">
              <PlanoraMark />
              <div className="min-w-0 flex-1 text-left">
                <span className="block truncate text-[16px] font-semibold tracking-[-.055em] text-sidebar-foreground">Planora<span className="text-[#168451]">.</span></span>
                <span className="block text-[10px] font-medium text-muted-foreground">Superadmin</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="gap-0">
        <SidebarGroup className="pb-2 pt-0">
          <SidebarMenu>
            <SidebarMenuItem className="flex items-center gap-1.5">
              {user.platformRole !== "viewer" && <SidebarMenuButton onClick={createCompany}
                tooltip="Criar empresa"
                className="h-9 min-w-8 flex-1 rounded-lg bg-[#1e211f] px-2.5 text-white hover:bg-[#383b39] hover:text-white active:bg-[#383b39] active:text-white">
                <Plus className="size-4" />
                <span className="text-[12px] font-medium">Criar empresa</span>
              </SidebarMenuButton>}
              <Button variant="outline" size="icon" aria-label="Pesquisar páginas" title="Pesquisar páginas"
                onClick={() => {
                  if (searchVisible) {
                    setSearchVisible(false)
                    setSearch("")
                  } else openSearch()
                }}
                className="size-9 shrink-0 rounded-lg border-sidebar-border bg-background/80 shadow-none group-data-[collapsible=icon]:hidden">
                <Search className="size-4" />
              </Button>
            </SidebarMenuItem>
          </SidebarMenu>
          {searchVisible && (
            <div className="relative mt-2.5 group-data-[collapsible=icon]:hidden">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input ref={searchRef} value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Buscar no menu..." aria-label="Buscar no menu" className="h-9 rounded-lg bg-background pl-8 pr-7 text-[12px]" />
              <Button variant="ghost" size="icon-xs" aria-label="Fechar pesquisa"
                onClick={() => { setSearchVisible(false); setSearch("") }}
                className="absolute right-1 top-1/2 -translate-y-1/2"><X className="size-3" /></Button>
            </div>
          )}
        </SidebarGroup>

        {navGroups.map((group, index) => {
          const items = group.items.map(item => user.platformRole === "viewer"
            ? { ...item, subItems: item.subItems?.filter(child => child.action !== "create") }
            : item).filter(item =>
            item.title.toLocaleLowerCase("pt-BR").includes(query) ||
            item.subItems?.some(sub => sub.title.toLocaleLowerCase("pt-BR").includes(query))
          )
          return items.length ? (
            <NavGroup
              key={group.label || index}
              label={group.label}
              items={items}
              pathname={activeSection}
              onNavigate={navigate}
              onCreate={createCompany}
            />
          ) : null
        })}
        {query && !found && <p className="px-4 py-2 text-[12px] text-muted-foreground">Nenhum resultado.</p>}
      </SidebarContent>

      <SidebarFooter className="gap-3 px-2 pb-3 pt-2">
        {showSidebarCard && (
          <div
            data-planora-sidebar-highlight
            className="relative overflow-hidden rounded-xl border border-sidebar-border bg-background/70 px-3 pb-3 pt-2 group-data-[collapsible=icon]:hidden"
          >
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={dismissSidebarCard}
              aria-label="Fechar cartão de apresentação"
              title="Fechar cartão"
              className="absolute right-2 top-2 z-10 size-6 rounded-full bg-background/90 text-muted-foreground hover:bg-background hover:text-foreground"
            >
              <X className="size-3.5" />
            </Button>
            <img
              src="/illustrations/sidebar-highlight.webp"
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              width={220}
              height={137}
              className="mx-auto h-[113px] w-full select-none object-contain"
            />
            <p className="mt-1 text-[12px] font-semibold tracking-[-.015em] text-sidebar-foreground">
              Tudo em um só lugar
            </p>
            <p className="mt-1 text-[11px] leading-[1.5] text-muted-foreground">
              Organize e acompanhe suas empresas com facilidade.
            </p>
          </div>
        )}
        <SidebarMenu className="gap-0.5">
          <SidebarMenuItem>
            <SidebarMenuButton disabled tooltip="Ajuda e suporte · Em breve" className="h-8 text-[12px] text-sidebar-foreground/70">
              <HelpCircle className="size-4" />
              <span>Ajuda e suporte</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={openSearch} tooltip="Atalho de busca: Ctrl + K" className="h-8 text-[12px] text-sidebar-foreground/75">
              <Keyboard className="size-4" />
              <span>Atalho de busca</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <p className="px-2 text-[10px] text-muted-foreground group-data-[collapsible=icon]:hidden">© {new Date().getFullYear()} Planora</p>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
