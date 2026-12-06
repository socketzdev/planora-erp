import { useCallback, useEffect, useRef, useState } from "react"
import {
  BarChart3, Check, ChefHat, ChevronRight, ChevronsUpDown, ClipboardList,
  Clock3, Ellipsis, History, LayoutGrid, LogOut, PackageCheck, Printer,
  Search, Settings2, UsersRound, UtensilsCrossed, Wallet, X,
} from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger,
} from "@/components/ui/sheet"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarHeader, SidebarInput, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarRail, useSidebar,
} from "@/components/ui/sidebar"

const sections = [
  { id:"overview", label:"Visão geral", icon:LayoutGrid },
  { id:"tables", label:"Mesas", icon:Clock3 },
  { id:"orders", label:"Pedidos", icon:ClipboardList },
  { id:"cashier", label:"Caixa", icon:Wallet },
  { id:"kitchen", label:"Cozinha", icon:ChefHat },
  { id:"catalog", label:"Cardápio", icon:UtensilsCrossed },
  { id:"inventory", label:"Estoque", icon:PackageCheck },
  { id:"reports", label:"Relatórios", icon:BarChart3 },
  { id:"print", label:"Impressão", icon:Printer },
  { id:"logs", label:"Histórico", icon:History },
  { id:"team", label:"Equipe", icon:UsersRound },
] as const

export type FoodOwnerTab = typeof sections[number]["id"]
type Section = typeof sections[number]

// Match the compact shadcn navigation composition used by the Superadmin.
// Keep every screen accessible; only the desktop presentation changes.
const groups:{label:string; ids:FoodOwnerTab[]}[]=[
  {label:"Painel",ids:["overview","reports"]},
  {label:"Operação",ids:["tables","orders","kitchen","cashier","print"]},
  {label:"Gestão",ids:["catalog","inventory","team","logs"]},
]

// Keep Mesas as the second mobile tab after Início.
const primary=sections.slice(0,4)
const more=sections.slice(4)

export function foodOwnerTabLabel(tab:FoodOwnerTab){
  return sections.find(item=>item.id===tab)?.label??"Visão geral"
}

type Props = {
  tab:FoodOwnerTab
  onChange:(next:FoodOwnerTab)=>void
  companyName:string
  email:string
  onAccount:()=>void
  onLogout:()=>Promise<void>
}

export function FoodOwnerNavigation({tab,onChange,companyName,email,onAccount,onLogout}:Props){
  const [moreOpen,setMoreOpen]=useState(false)
  const [searchVisible,setSearchVisible]=useState(false)
  const [search,setSearch]=useState("")
  const searchRef=useRef<HTMLInputElement>(null)
  const {isMobile,setOpenMobile,setOpen}=useSidebar()
  const initials=email.split("@")[0]?.slice(0,2).toUpperCase()||"PF"
  const query=search.trim().toLocaleLowerCase("pt-BR")
  const hasMatches=sections.some(item=>item.label.toLocaleLowerCase("pt-BR").includes(query))

  function choose(section:Section){
    setMoreOpen(false)
    setSearchVisible(false)
    setSearch("")
    onChange(section.id)
    if(isMobile)setOpenMobile(false)
    if(typeof window!=="undefined"&&window.matchMedia("(max-width: 767px)").matches)
      window.scrollTo({top:0,behavior:"auto"})
  }

  const openSearch=useCallback(()=>{
    if(isMobile)setOpenMobile(true)
    else setOpen(true)
    setSearchVisible(true)
    requestAnimationFrame(()=>searchRef.current?.focus())
  },[isMobile,setOpenMobile,setOpen])

  useEffect(()=>{
    const listener=(event:KeyboardEvent)=>{
      if(!(event.ctrlKey||event.metaKey)||event.key.toLowerCase()!=="k")return
      if(document.querySelector('[role="dialog"][data-state="open"]'))return
      const target=event.target
      if(target instanceof HTMLElement&&(target.isContentEditable||["INPUT","TEXTAREA","SELECT"].includes(target.tagName)))return
      event.preventDefault()
      openSearch()
    }
    window.addEventListener("keydown",listener)
    return()=>window.removeEventListener("keydown",listener)
  },[openSearch])

  return <>
    <Sidebar data-food-sidebar side={isMobile?"right":"left"} collapsible="icon" variant="inset" className="border-r border-sidebar-border/70">
      <SidebarHeader className="gap-2 pb-1 pt-3">
        <div className="flex items-center justify-between px-1 md:hidden">
          <span className="text-[18px] font-semibold tracking-tight">Menu do restaurante</span>
          <Button type="button" variant="ghost" size="icon" aria-label="Fechar menu" onClick={()=>setOpenMobile(false)} className="size-10 rounded-full">
            <X aria-hidden="true" className="size-4"/>
          </Button>
        </div>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" tooltip="Planora Food" onClick={()=>choose(sections[0])}
              className="h-11 gap-2.5 rounded-lg px-2 text-sidebar-foreground">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-foreground text-background">
                <ChefHat aria-hidden="true" className="size-[19px]"/>
              </span>
              <span className="min-w-0 flex-1 overflow-hidden text-left">
                <span className="block truncate text-[15px] font-semibold tracking-[-.04em]">Planora<span className="text-primary">.</span> Food</span>
                <span className="block truncate text-[10px] font-medium text-muted-foreground">{companyName}</span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="gap-0">
        <SidebarGroup className="px-2 pb-2 pt-1">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton type="button" tooltip="Buscar páginas · Ctrl + K"
                onClick={()=>{
                  if(searchVisible){setSearchVisible(false);setSearch("")}
                  else openSearch()
                }}
                className="h-9 rounded-lg px-2.5 text-[12px] text-sidebar-foreground/75 hover:bg-sidebar-accent">
                <Search aria-hidden="true" className="size-4"/>
                <span>Buscar páginas</span>
                <span className="ml-auto rounded border border-sidebar-border/70 px-1.5 py-0.5 text-[10px] text-muted-foreground group-data-[collapsible=icon]:hidden">Ctrl K</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
          {searchVisible&&<div className="relative mt-2 group-data-[collapsible=icon]:hidden">
            <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"/>
            <SidebarInput ref={searchRef} value={search} onChange={event=>setSearch(event.target.value)}
              aria-label="Buscar no menu" placeholder="Pesquisar seções..." className="h-9 rounded-lg bg-background pl-8 pr-8 text-[12px]"/>
            <Button variant="ghost" size="icon-xs" aria-label="Limpar pesquisa"
              onClick={()=>{setSearch("");searchRef.current?.focus()}}
              className="absolute right-1 top-1/2 -translate-y-1/2"><X className="size-3.5"/></Button>
          </div>}
        </SidebarGroup>

        <nav aria-label="Seções do Food">
          {groups.map(group=>{
            const visible=sections.filter(section=>group.ids.includes(section.id)&&section.label.toLocaleLowerCase("pt-BR").includes(query))
            if(!visible.length)return null
            return <SidebarGroup key={group.label} className="px-2 py-1.5">
              <SidebarGroupLabel className="h-8 px-2.5 text-[11px] font-medium text-sidebar-foreground/60">{group.label}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu className="gap-0.5">
                  {visible.map(section=><SidebarMenuItem key={section.id}>
                    <SidebarMenuButton type="button" size="default" tooltip={section.label}
                      isActive={tab===section.id} aria-current={tab===section.id?"page":undefined}
                      onClick={()=>choose(section)}
                      className="h-9 rounded-lg px-2.5 text-[12px] font-medium text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-foreground data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold data-[active=true]:text-sidebar-foreground">
                      <section.icon aria-hidden="true" className="size-4"/>
                      <span>{section.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>)}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          })}
          {query&&!hasMatches&&<p role="status" className="px-4 py-3 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">Nenhuma seção encontrada.</p>}
        </nav>
      </SidebarContent>

      <SidebarFooter className="gap-1 border-t border-sidebar-border/60 px-2 pb-3 pt-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" tooltip="Minha conta"
                  className="h-11 gap-2.5 rounded-lg px-2 hover:bg-sidebar-accent">
                  <Avatar className="size-8">
                    <AvatarFallback className="bg-muted text-[11px] font-semibold text-sidebar-foreground">{initials}</AvatarFallback>
                  </Avatar>
                  <span className="min-w-0 flex-1 truncate text-left text-[12px] font-medium">{email}</span>
                  <ChevronsUpDown aria-hidden="true" className="ml-auto size-4 text-muted-foreground group-data-[collapsible=icon]:hidden"/>
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" side="top" className="w-60">
                <DropdownMenuLabel className="truncate">{email}</DropdownMenuLabel>
                <DropdownMenuSeparator/>
                <DropdownMenuItem onSelect={onAccount}><Settings2 className="size-4"/> Minha conta</DropdownMenuItem>
                <DropdownMenuItem onSelect={()=>void onLogout()} className="text-destructive">
                  <LogOut className="size-4"/> Sair
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail/>
    </Sidebar>

    <nav data-food-tabbar aria-label="Seções do Food"
      className="fixed inset-x-3 bottom-[max(10px,env(safe-area-inset-bottom))] z-40 mx-auto max-w-lg rounded-[22px] border border-border/65 bg-background/90 p-1.5 shadow-[0_12px_36px_rgb(16_24_20_/_0.10)] backdrop-blur-2xl md:hidden">
      <div data-food-tabbar-items className="grid grid-cols-5 gap-1">
        {primary.map(section=><Button key={section.id} type="button" size="lg" variant="ghost"
          aria-current={tab===section.id?"page":undefined} onClick={()=>choose(section)}
          className={"flex h-[54px] min-w-0 flex-col gap-1 rounded-xl px-0.5 text-[10px] font-medium leading-none "+
            (tab===section.id?"bg-accent/80 text-accent-foreground hover:bg-accent":"text-muted-foreground")}>
          <section.icon aria-hidden="true" className="size-[19px]"/>
          <span>{section.id==="overview"?"Início":section.label}</span>
        </Button>)}
        <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
          <SheetTrigger asChild>
            <Button type="button" variant="ghost" size="lg"
              data-food-tab-selected={more.some(section=>section.id===tab)||undefined}
              className={"flex h-[54px] min-w-0 flex-col gap-1 rounded-xl px-0.5 text-[10px] font-medium leading-none "+
                (more.some(section=>section.id===tab)?"bg-accent text-accent-foreground":"text-muted-foreground")}>
              <Ellipsis aria-hidden="true" className="size-[19px]"/><span>Mais</span>
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" data-food-more showCloseButton={false}
            className="max-h-[86svh] gap-3 overflow-y-auto rounded-t-[26px] border-t bg-background p-5 pb-[max(24px,env(safe-area-inset-bottom))]">
            <SheetHeader className="px-0 pb-2 pt-1 text-left">
              <SheetTitle className="text-xl">Mais</SheetTitle>
              <SheetDescription className="sr-only">Outras seções do restaurante</SheetDescription>
            </SheetHeader>
            <div data-food-group className="space-y-1">
              {more.map(section=><Button key={section.id} type="button" size="lg" variant="ghost"
                data-food-row aria-current={tab===section.id?"page":undefined}
                onClick={()=>choose(section)}
                className={"h-12 w-full justify-start gap-3 rounded-lg px-3 text-[14px] font-medium "+
                  (tab===section.id?"bg-accent text-accent-foreground":"text-foreground/80")}>
                <section.icon aria-hidden="true" className="size-[18px] text-muted-foreground"/>
                <span className="flex-1 text-left">{section.label}</span>
                {tab===section.id?<Check aria-hidden="true" className="size-4"/>:<ChevronRight aria-hidden="true" className="size-4 text-muted-foreground"/>}
              </Button>)}
            </div>
            <Button variant="outline" size="lg" onClick={()=>setMoreOpen(false)} className="mt-1 h-10 w-full rounded-lg">Fechar</Button>
          </SheetContent>
        </Sheet>
      </div>
    </nav>
  </>
}
