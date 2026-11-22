import { useState } from "react"
import {
  BarChart3, Check, ChevronRight, ClipboardList, Clock3, Ellipsis, History,
  LayoutGrid, PackageCheck, Printer, UsersRound, UtensilsCrossed, Wallet,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"

const sections = [
  { id:"overview", label:"Visão geral", icon:LayoutGrid },
  { id:"tables", label:"Mesas", icon:Clock3 },
  { id:"catalog", label:"Cardápio", icon:UtensilsCrossed },
  { id:"inventory", label:"Estoque", icon:PackageCheck },
  { id:"orders", label:"Pedidos", icon:ClipboardList },
  { id:"cashier", label:"Caixa", icon:Wallet },
  { id:"reports", label:"Relatórios", icon:BarChart3 },
  { id:"print", label:"Impressão", icon:Printer },
  { id:"logs", label:"Histórico", icon:History },
  { id:"team", label:"Equipe", icon:UsersRound },
] as const

export type FoodOwnerTab=typeof sections[number]["id"]
type OwnerSection=typeof sections[number]
const primaryIds=["overview","orders","tables","cashier"]
const primary=primaryIds.map(id=>sections.find(section=>section.id===id)!)
const more=sections.filter(section=>!primaryIds.includes(section.id))

export function foodOwnerTabLabel(tab:FoodOwnerTab){
  return sections.find(section=>section.id===tab)?.label
}

export function FoodOwnerNavigation({tab,onChange}:{tab:FoodOwnerTab;onChange:(tab:FoodOwnerTab)=>void}){
  const [moreOpen,setMoreOpen]=useState(false)
  function choose(section:OwnerSection){
    setMoreOpen(false)
    onChange(section.id)
    if(window.matchMedia("(max-width: 767px)").matches)window.scrollTo({top:0,behavior:"smooth"})
  }
  return <>
    <Card className="sticky top-[96px] hidden h-fit gap-0 overflow-hidden rounded-[20px] border-[#e7ece8] bg-white py-0 shadow-[0_2px_12px_rgba(16,24,16,.025)] md:block">
      <CardContent className="p-3">
        <p className="px-3 pb-2 pt-3 text-[10px] font-semibold uppercase tracking-[.15em] text-[#94a096]">Restaurante</p>
        <nav aria-label="Seções do Food" className="flex flex-col gap-1">
          {sections.map((section,index)=><div key={section.id}>
            {index===6&&<Separator className="my-2 bg-[#eef1ef]"/>}
            <Button type="button" variant="ghost" size="lg"
              onClick={()=>choose(section)} aria-current={tab===section.id?"page":undefined}
              className={"h-10 w-full justify-start gap-3 rounded-xl px-3 text-[13px] font-medium transition-colors "+
                (tab===section.id
                  ?"bg-[#edf7ef] font-semibold text-[#247447] hover:bg-[#e9f5ec] hover:text-[#247447]"
                  :"text-[#607066] hover:bg-[#f6f8f6] hover:text-[#25352a]")}>
              <section.icon className="size-[17px]" strokeWidth={1.85}/>
              <span className="flex-1 text-left">{section.label}</span>
              {tab===section.id&&<span className="size-1.5 rounded-full bg-[#5dac72]"/>}
            </Button>
          </div>)}
        </nav>
        <Separator className="my-3 bg-[#eef1ef]"/>
        <p className="px-3 pb-2 text-[11px] leading-4 text-[#98a39a]">Planora Food</p>
      </CardContent>
    </Card>

    <nav data-food-tabbar aria-label="Seções do Food"
      className="fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-40 rounded-[22px] border border-[#e8ece9] bg-white/95 p-1.5 shadow-[0_10px_35px_rgba(20,35,25,.14)] backdrop-blur-2xl md:hidden">
      <div data-food-tabbar-items className="grid grid-cols-5 gap-0.5">
        {primary.map(section=><Button type="button" key={section.id} variant="ghost" size="lg"
          onClick={()=>choose(section)} aria-current={tab===section.id?"page":undefined}
          className={"relative flex h-[54px] min-w-0 flex-col gap-1 rounded-[16px] px-0.5 py-1.5 text-[10px] font-medium leading-none shadow-none "+
            (tab===section.id?"bg-[#edf7ef] text-[#27784a] hover:bg-[#eaf5ed] hover:text-[#27784a]":"text-[#7a8880] hover:bg-[#f3f6f3]")}>
          <section.icon className="size-[19px]" strokeWidth={1.85} aria-hidden="true"/>
          <span>{section.id==="overview"?"Início":section.label}</span>
        </Button>)}
        <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
          <DialogTrigger asChild>
            <Button type="button" variant="ghost" size="lg"
              data-food-tab-selected={more.some(section=>section.id===tab)||undefined}
              className={"flex h-[54px] min-w-0 flex-col gap-1 rounded-[16px] px-0.5 py-1.5 text-[10px] font-medium leading-none "+
                (more.some(section=>section.id===tab)?"bg-[#edf7ef] text-[#27784a]":"text-[#7a8880]")}>
              <Ellipsis className="size-[19px]" aria-hidden="true"/>
              <span>Mais</span>
            </Button>
          </DialogTrigger>
          <DialogContent data-food-more className="max-h-[88svh] overflow-y-auto">
            <DialogTitle className="text-xl tracking-tight">Mais</DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">Outras áreas do restaurante</DialogDescription>
            <div data-food-group className="space-y-1 rounded-2xl bg-white p-1">
              {more.map(section=><Button key={section.id} type="button" variant="ghost" size="lg"
                data-food-row aria-current={tab===section.id?"page":undefined}
                onClick={()=>choose(section)}
                className={"h-12 w-full justify-start gap-3 rounded-xl px-3 text-[14px] font-medium "+
                  (tab===section.id?"bg-[#edf7ef] text-[#27784a]":"text-[#4b5d50]")}>
                <span data-food-section-icon className="flex size-8 items-center justify-center rounded-lg bg-[#f2f5f2] text-[#4a8b5d]">
                  <section.icon className="size-4" aria-hidden="true"/>
                </span>
                <span className="flex-1 text-left">{section.label}</span>
                {tab===section.id?<Check className="size-4" aria-hidden="true"/>:<ChevronRight className="size-4 text-muted-foreground" aria-hidden="true"/>}
              </Button>)}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </nav>
  </>
}
