import { useState } from "react"
import {
  BarChart3, Check, ChevronRight, ClipboardList, Clock3, Ellipsis, History,
  LayoutGrid, PackageCheck, Printer, UsersRound, UtensilsCrossed, Wallet,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarSeparator,
} from "@/components/ui/sidebar"
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger,
} from "@/components/ui/sheet"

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

export type FoodOwnerTab=typeof sections[number]["id"]
type Section=typeof sections[number]
const primaryIds=["overview","orders","tables","cashier"]
const primary=primaryIds.map(id=>sections.find(section=>section.id===id)!)
const more=sections.filter(section=>!primaryIds.includes(section.id))
const groups=[
  {label:"Operação",sections:sections.slice(0,6)},
  {label:"Administração",sections:sections.slice(6)},
]

export function foodOwnerTabLabel(tab:FoodOwnerTab){
  return sections.find(section=>section.id===tab)?.label
}
export function FoodOwnerNavigation({tab,onChange}:{tab:FoodOwnerTab;onChange:(value:FoodOwnerTab)=>void}){
  const [moreOpen,setMoreOpen]=useState(false)
  const onChoose=(section:Section)=>{
    setMoreOpen(false)
    onChange(section.id)
    if(typeof window!=="undefined")window.scrollTo(0,0)
  }
  return <>
    <Sidebar data-food-sidebar side="left" variant="sidebar" collapsible="icon" className="border-r border-border/70 bg-white">
      <SidebarHeader className="px-4 pb-1 pt-5 group-data-[collapsible=icon]:px-2">
        <span className="truncate px-2 text-[11px] font-semibold uppercase tracking-[.12em] text-muted-foreground group-data-[collapsible=icon]:sr-only">Menu</span>
      </SidebarHeader>
      <SidebarContent className="gap-0 px-2 pb-4">
        <nav aria-label="Seções do Food" className="space-y-2">
          {groups.map((group,index)=><div key={group.label}>
            {index>0&&<SidebarSeparator className="mx-2 my-3 w-[calc(100%-1rem)]"/>}
            <SidebarGroup className="p-1">
              <SidebarGroupLabel className="px-3 text-[11px] tracking-wide">{group.label}</SidebarGroupLabel>
              <SidebarMenu className="gap-0.5">
                {group.sections.map(section=><SidebarMenuItem key={section.id}>
                  <SidebarMenuButton type="button" size="lg" isActive={tab===section.id}
                    aria-current={tab===section.id?"page":undefined} tooltip={section.label}
                    onClick={()=>onChoose(section)}
                    className="h-10 rounded-lg px-3 text-[13px] text-foreground/75 data-[active=true]:bg-accent data-[active=true]:font-semibold data-[active=true]:text-accent-foreground hover:text-foreground">
                    <section.icon aria-hidden="true" className="size-4"/>
                    <span>{section.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>)}
              </SidebarMenu>
            </SidebarGroup>
          </div>)}
        </nav>
      </SidebarContent>
    </Sidebar>
    <nav data-food-tabbar aria-label="Seções do Food"
      className="fixed inset-x-3 bottom-[max(10px,env(safe-area-inset-bottom))] z-40 mx-auto max-w-lg rounded-2xl border border-border bg-white/95 p-1 shadow-[0_8px_32px_rgba(20,30,23,.12)] backdrop-blur-xl md:hidden">
      <div data-food-tabbar-items className="grid grid-cols-5 gap-0.5">
        {primary.map(section=><Button key={section.id} type="button" size="lg" variant="ghost"
          aria-current={tab===section.id?"page":undefined} onClick={()=>onChoose(section)}
          className={"flex h-14 min-w-0 flex-col gap-1 rounded-xl px-0.5 text-[10px] font-medium leading-none "+
            (tab===section.id?"bg-accent text-accent-foreground hover:bg-accent":"text-muted-foreground")}>
          <section.icon aria-hidden="true" className="size-[19px]"/>
          <span>{section.id==="overview"?"Início":section.label}</span>
        </Button>)}
        <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
          <SheetTrigger asChild>
            <Button type="button" variant="ghost" size="lg"
              data-food-tab-selected={more.some(section=>section.id===tab)||undefined}
              className={"flex h-14 min-w-0 flex-col gap-1 rounded-xl px-0.5 text-[10px] font-medium leading-none "+
                (more.some(section=>section.id===tab)?"bg-accent text-accent-foreground":"text-muted-foreground")}>
              <Ellipsis aria-hidden="true" className="size-[19px]"/>Mais
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" data-food-more showCloseButton={false}
            className="max-h-[88svh] gap-3 overflow-y-auto rounded-t-[26px] border-t bg-white p-5 pb-[max(24px,env(safe-area-inset-bottom))] shadow-2xl">
            <SheetHeader className="px-0 pb-3 pt-1 text-left">
              <SheetTitle className="text-[20px] tracking-tight">Mais</SheetTitle>
              <SheetDescription className="sr-only">Outras seções do Planora Food</SheetDescription>
            </SheetHeader>
            <div data-food-group className="space-y-1">
              {more.map(section=><Button key={section.id} type="button" size="lg" variant="ghost"
                data-food-row aria-current={tab===section.id?"page":undefined}
                onClick={()=>onChoose(section)}
                className={"h-12 w-full justify-start gap-3 rounded-xl px-3 text-[14px] font-medium "+
                  (tab===section.id?"bg-accent text-accent-foreground":"text-foreground/80")}>
                <section.icon aria-hidden="true" className="size-[18px] text-muted-foreground"/>
                <span className="flex-1 text-left">{section.label}</span>
                {tab===section.id?<Check aria-hidden="true" className="size-4"/>:<ChevronRight aria-hidden="true" className="size-4 text-muted-foreground"/>}
              </Button>)}
            </div>
            <Button variant="outline" size="lg" onClick={()=>setMoreOpen(false)} className="mt-2 h-11 w-full rounded-xl">Fechar</Button>
          </SheetContent>
        </Sheet>
      </div>
    </nav>
  </>
}
