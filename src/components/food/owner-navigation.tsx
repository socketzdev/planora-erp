import { useState } from "react"
import {
  BarChart3, Check, ChevronRight, ClipboardList, Clock3, Ellipsis, History,
  LayoutGrid, PackageCheck, Printer, UsersRound, UtensilsCrossed, Wallet,
} from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"

const sections = [
  { id: "overview", label: "Visão geral", icon: LayoutGrid },
  { id: "tables", label: "Mesas", icon: Clock3 },
  { id: "catalog", label: "Cardápio", icon: UtensilsCrossed },
  { id: "inventory", label: "Estoque", icon: PackageCheck },
  { id: "orders", label: "Pedidos", icon: ClipboardList },
  { id: "cashier", label: "Caixa", icon: Wallet },
  { id: "reports", label: "Relatórios", icon: BarChart3 },
  { id: "print", label: "Impressão", icon: Printer },
  { id: "logs", label: "Histórico", icon: History },
  { id: "team", label: "Equipe", icon: UsersRound },
] as const

export type FoodOwnerTab = typeof sections[number]["id"]
type OwnerSection = typeof sections[number]
const primaryTabs = ["overview", "orders", "tables", "cashier"]
const primary = primaryTabs.map(id => sections.find(section => section.id === id)!)
const more = sections.filter(section => !primaryTabs.includes(section.id))

export function foodOwnerTabLabel(tab: FoodOwnerTab) {
  return sections.find(section => section.id === tab)?.label
}

export function FoodOwnerNavigation({ tab, onChange }: { tab: FoodOwnerTab; onChange: (tab: FoodOwnerTab) => void }) {
  const [moreOpen, setMoreOpen] = useState(false)
  function choose(section: OwnerSection) {
    setMoreOpen(false)
    onChange(section.id)
    if (window.matchMedia("(max-width: 767px)").matches) window.scrollTo(0, 0)
  }

  return <>
    <nav aria-label="Seções do Food" className="hidden gap-1 pb-1 md:flex md:flex-col">
      {sections.map(section => <button type="button" key={section.id} onClick={() => choose(section)}
        aria-current={tab === section.id ? "page" : undefined}
        className={"flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-left text-[13px] transition-colors " +
          (tab === section.id ? "bg-[#eff7f1] font-semibold text-[#246c43]" : "text-[#5c6860] hover:bg-[#f5f7f5]")}>
        <section.icon className="size-4"/>{section.label}
      </button>)}
    </nav>
    <nav data-food-tabbar aria-label="Seções do Food" className="md:hidden">
      <div data-food-tabbar-items>
        {primary.map(section => <button type="button" key={section.id} onClick={() => choose(section)}
          aria-current={tab === section.id ? "page" : undefined}>
          <section.icon aria-hidden="true"/>{section.id === "overview" ? "Início" : section.label}
        </button>)}
        <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
          <DialogTrigger type="button" data-food-tab-selected={more.some(section => section.id === tab) || undefined}>
            <Ellipsis aria-hidden="true"/>Mais
          </DialogTrigger>
          <DialogContent data-food-more>
            <DialogTitle>Mais</DialogTitle>
            <DialogDescription className="sr-only">Outras seções do Planora Food</DialogDescription>
            <div data-food-group>
              {more.map(section => <button key={section.id} type="button" data-food-row
                aria-current={tab === section.id ? "page" : undefined} onClick={() => choose(section)}>
                <span data-food-section-icon><section.icon aria-hidden="true"/></span>
                <span>{section.label}</span>
                {tab === section.id ? <Check aria-hidden="true"/> : <ChevronRight aria-hidden="true"/>}
              </button>)}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </nav>
  </>
}
