import { useState } from "react"
import {
  BarChart3, Check, ChefHat, ChevronRight, ChevronsUpDown, ClipboardList,
  Clock3, Ellipsis, History, LayoutGrid, LogOut, PackageCheck, Printer,
  Settings2, UsersRound, UtensilsCrossed, Wallet,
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
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel,
  SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarRail,
  SidebarSeparator,
} from "@/components/ui/sidebar"

const sections = [
  { id:"overview", label:"Visão geral", icon:LayoutGrid },
  { id:"orders", label:"Pedidos", icon:ClipboardList },
  { id:"tables", label:"Mesas", icon:Clock3 },
  { id:"cashier", label:"Caixa", icon:Wallet },
  { id:"catalog", label:"Cardápio", icon:UtensilsCrossed },
  { id:"inventory", label:"Estoque", icon:PackageCheck },
  { id:"reports", label:"Relatórios", icon:BarChart3 },
  { id:"print", label:"Impressão", icon:Printer },
  { id:"logs", label:"Histórico", icon:History },
  { id:"team", label:"Equipe", icon:UsersRound },
] as const

export type FoodOwnerTab = typeof sections[number]["id"]
type Section = typeof sections[number]

const primary = sections.slice(0,4)
const more = sections.slice(4)
const groups = [
  { label:"Operação", items:sections.slice(0,6) },
  { label:"Gestão", items:sections.slice(6) },
]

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
  const initials = email.split("@")[0]?.slice(0,2).toUpperCase() || "PF"

  function choose(section:Section){
    setMoreOpen(false)
    onChange(section.id)
    if(typeof window!=="undefined" && window.matchMedia("(max-width: 767px)").matches)
      window.scrollTo({top:0,behavior:"auto"})
  }

  return <>
    <Sidebar data-food-sidebar collapsible="icon" variant="sidebar" className="border-r border-sidebar-border/70 bg-sidebar">
      <SidebarHeader className="gap-3 border-b border-sidebar-border/60 px-3 py-4">
        <div className="flex min-w-0 items-center gap-3 px-1 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-foreground text-background">
            <ChefHat aria-hidden="true" className="size-[18px]"/>
          </div>
          <div className="min-w-0 flex-1 overflow-hidden group-data-[collapsible=icon]:hidden">
            <p className="truncate text-[13px] font-semibold leading-5 tracking-tight">{companyName}</p>
            <p className="truncate text-[11px] text-muted-foreground">Planora Food</p>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent className="gap-2 px-2 pt-4">
        <nav aria-label="Seções do Food">
          {groups.map((group,index)=><div key={group.label}>
            {index>0&&<SidebarSeparator className="mx-2 my-3 w-auto opacity-65"/>}
            <SidebarGroup className="p-1">
              <SidebarGroupLabel className="px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">{group.label}</SidebarGroupLabel>
              <SidebarMenu className="gap-0.5">
                {group.items.map(section=><SidebarMenuItem key={section.id}>
                  <SidebarMenuButton type="button" size="lg" tooltip={section.label}
                    isActive={tab===section.id} aria-current={tab===section.id?"page":undefined}
                    onClick={()=>choose(section)}
                    className="h-10 rounded-xl px-3 text-[13px] text-sidebar-foreground/85 transition-colors hover:bg-sidebar-accent/55 data-[active=true]:bg-sidebar-accent/80 data-[active=true]:font-semibold data-[active=true]:text-sidebar-accent-foreground">
                    <section.icon aria-hidden="true" className="size-[17px]"/>
                    <span>{section.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>)}
              </SidebarMenu>
            </SidebarGroup>
          </div>)}
        </nav>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border/60 p-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" tooltip="Minha conta" className="h-12 rounded-xl px-2 hover:bg-sidebar-accent/55">
                  <Avatar className="size-8"><AvatarFallback className="bg-muted text-[11px] font-semibold text-foreground">{initials}</AvatarFallback></Avatar>
                  <span className="min-w-0 flex-1 truncate text-left text-[12px] font-medium">{email}</span>
                  <ChevronsUpDown aria-hidden="true" className="ml-auto size-4 text-muted-foreground"/>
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
