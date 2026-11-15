import { useEffect, useRef, useState } from "react"
import { Plus, Search, Store, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup,
  SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarRail, useSidebar
} from "@/components/ui/sidebar"
import { NavGroup } from "@/components/nav-group"
import { navGroups } from "@/components/app-shared"
import type { ShellProps, Section } from "@/components/app-shell"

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

export function AppSidebar({ activeSection, onNavigate, onCreate }: ShellProps) {
  const { isMobile, setOpenMobile, setOpen } = useSidebar()
  const [searchVisible, setSearchVisible] = useState(false)
  const [search, setSearch] = useState("")
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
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

  const query = search.trim().toLocaleLowerCase("pt-BR")

  return (
    <Sidebar collapsible="icon" variant="inset" className="border-r border-sidebar-border/70">
      <SidebarHeader className="gap-3 pb-1 pt-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" tooltip="Planora" onClick={() => navigate("overview")} className="h-11 gap-2.5">
              <PlanoraMark />
              <div className="min-w-0 flex-1 text-left">
                <span className="block truncate text-[17px] font-semibold tracking-[-.055em] text-sidebar-foreground">Planora<span className="text-[#168451]">.</span></span>
                <span className="block text-[10px] font-medium text-muted-foreground">Superadmin</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="gap-1">
        <SidebarGroup className="pb-2 pt-0">
          <SidebarMenu>
            <SidebarMenuItem className="flex items-center gap-1.5">
              <SidebarMenuButton onClick={() => { onCreate(); if (isMobile) setOpenMobile(false) }}
                tooltip="Criar empresa" className="min-w-8 flex-1 bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground active:bg-primary/90 active:text-primary-foreground">
                <Plus className="size-4" />
                <span className="text-[13px] font-medium">Criar empresa</span>
              </SidebarMenuButton>
              <Button variant="outline" size="icon" aria-label="Pesquisar páginas" title="Pesquisar páginas"
                onClick={() => { setSearchVisible(x => !x); setOpen(true); requestAnimationFrame(() => searchRef.current?.focus()) }}
                className="size-8 shrink-0 group-data-[collapsible=icon]:hidden">
                <Search className="size-4" />
              </Button>
            </SidebarMenuItem>
          </SidebarMenu>
          {searchVisible && (
            <div className="relative mt-3 group-data-[collapsible=icon]:hidden">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input ref={searchRef} value={search} onChange={e=>setSearch(e.target.value)}
                placeholder="Buscar no menu..." aria-label="Buscar no menu" className="h-9 pl-8 pr-7 text-[12px]" />
              <Button variant="ghost" size="icon-xs" aria-label="Fechar pesquisa"
                onClick={() => { setSearchVisible(false); setSearch("") }}
                className="absolute right-1 top-1/2 -translate-y-1/2"><X className="size-3" /></Button>
            </div>
          )}
        </SidebarGroup>

        {navGroups.map((group, index) => {
          const items=group.items.filter(item=>item.title.toLocaleLowerCase("pt-BR").includes(query))
          return items.length ? <NavGroup key={group.label || index} label={group.label} items={items} pathname={activeSection} onNavigate={navigate} /> : null
        })}
        {query && navGroups.every(group=>group.items.every(item=>!item.title.toLocaleLowerCase("pt-BR").includes(query))) &&
          <p className="px-4 py-2 text-xs text-muted-foreground">Nenhum resultado.</p>}
      </SidebarContent>

      <SidebarFooter className="gap-2 border-t border-sidebar-border/70 pb-3 pt-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Planora Food" className="h-10 cursor-default">
              <Store className="size-4 text-[#147d50]" />
              <span className="min-w-0 flex-1 text-[12px]">Planora Food</span>
              <span className="size-1.5 rounded-full bg-[#16a468] group-data-[collapsible=icon]:hidden" aria-label="Disponível" />
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <p className="px-2 text-[10px] text-muted-foreground group-data-[collapsible=icon]:hidden">© {new Date().getFullYear()} Planora</p>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
