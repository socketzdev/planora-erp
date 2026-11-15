import { useState } from "react"
import { Bell, Command, Search, Sparkles } from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { AppSidebar } from "@/app/sidebar"
import { AssistantPanel } from "@/features/assistant/assistant-panel"
import { DashboardPage } from "@/features/dashboard/dashboard-page"
import { FoodPage } from "@/features/food/food-page"
import { PlatformPage } from "@/features/platform/platform-page"
import {
  foodNavigation,
  initialCompanies,
  platformNavigation,
  type Company,
  type Screen,
} from "@/lib/planora"
import "./planora.css"

const screenTitle: Record<Screen, string> = {
  overview: "Visão geral",
  tables: "Mesas",
  orders: "Pedidos",
  products: "Produtos",
  customers: "Clientes",
  reports: "Relatórios",
  companies: "Empresas",
  plans: "Planos",
  settings: "Configurações",
}

function App() {
  const [screen, setScreen] = useState<Screen>("overview")
  const [companies, setCompanies] = useState<Company[]>(initialCompanies)
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState("")

  const navigation = [...foodNavigation, ...platformNavigation]
  const results = navigation.filter(({ label }) => label.toLocaleLowerCase("pt-BR").includes(searchTerm.toLocaleLowerCase("pt-BR")))

  const navigate = (destination: Screen) => {
    setScreen(destination)
    setSearchOpen(false)
    setSearchTerm("")
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  return (
    <div className="planora-app min-h-svh bg-[#fcfdfc] text-[#1b211d]">
      <AppSidebar active={screen} onNavigate={navigate} onOpenAssistant={() => setAssistantOpen(true)} />
      <div className="min-w-0 flex-1">
        <header className="planora-topbar sticky top-0 z-20 flex h-[77px] items-center justify-between border-b border-neutral-100 bg-white/95 px-5 pl-[76px] backdrop-blur-md lg:px-9">
          <div className="flex items-center gap-2 text-[12px]"><span className="text-muted-foreground">Workspace</span><span className="text-neutral-300">/</span><strong className="font-semibold text-neutral-800">{screenTitle[screen]}</strong></div>
          <div className="flex items-center gap-2 sm:gap-3">
            <Button variant="outline" className="hidden h-9 gap-2 rounded-xl border-neutral-100 px-3 text-[12px] text-muted-foreground shadow-none sm:flex" onClick={() => setSearchOpen(true)}><Search className="size-3.5"/>Buscar <kbd className="ml-8 rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px]">⌘ K</kbd></Button>
            <Button size="icon" variant="ghost" className="rounded-xl sm:hidden" aria-label="Buscar" onClick={() => setSearchOpen(true)}><Search className="size-[18px]"/></Button>
            <Button size="icon" variant="ghost" className="rounded-xl text-[#5d8762]" aria-label="Abrir assistente Planora AI" onClick={() => setAssistantOpen(true)}><Sparkles className="size-[18px]" /></Button>
            <span className="mx-1 hidden h-5 w-px bg-neutral-100 sm:block" />
            <Button size="icon" variant="ghost" className="rounded-xl" aria-label="Notificações de demonstração" title="Sem notificações nesta demonstração"><Bell className="size-[18px]"/></Button>
            <Avatar className="ml-1 size-9 border border-neutral-200"><AvatarFallback className="bg-[#eaf3eb] text-[11px] font-bold text-[#45784b]">PL</AvatarFallback></Avatar>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1510px] px-5 pb-16 pt-9 sm:px-7 lg:px-10 lg:pt-11">
          <div className="mb-5 flex justify-end"><Badge variant="outline" className="rounded-full border-[#e5ece5] bg-white px-3 py-1 text-[10px] font-medium text-[#648167]"><span className="mr-1.5 size-1.5 rounded-full bg-[#79ac7e]"/>Ambiente de demonstração</Badge></div>
          {screen === "overview" ? <DashboardPage onNavigate={navigate}/> :
            screen === "companies" || screen === "plans" || screen === "settings" ?
              <PlatformPage screen={screen} companies={companies} onAddCompany={(company) => setCompanies((all) => [...all, company])}/> :
              <FoodPage screen={screen}/>}
          <footer className="mt-14 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-5 text-[11px] text-muted-foreground"><span>© 2026 Planora · Uma nova forma de gerenciar.</span><span>Design system · shadcn/ui</span></footer>
        </main>
      </div>
      <AssistantPanel open={assistantOpen} onOpenChange={setAssistantOpen}/>
      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent className="max-w-md rounded-[20px] p-0">
          <DialogHeader className="border-b border-neutral-100 px-5 pb-4 pt-5"><DialogTitle className="flex items-center gap-2 text-sm"><Command className="size-4"/>Navegação rápida</DialogTitle><DialogDescription>Encontre uma área do Planora.</DialogDescription></DialogHeader>
          <div className="px-4 pb-4"><Input autoFocus aria-label="Buscar área" placeholder="Digite uma área..." className="mb-3 h-11 rounded-xl" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)}/>
            <div className="max-h-80 space-y-1 overflow-y-auto">{results.map(({id,label,icon:Icon})=><button key={id} type="button" className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[13px] hover:bg-neutral-50" onClick={()=>navigate(id)}><Icon className="size-4 text-muted-foreground"/>{label}<span className="ml-auto text-[11px] text-muted-foreground">Abrir</span></button>)}{results.length===0&&<p className="p-5 text-center text-xs text-muted-foreground">Nenhuma área encontrada.</p>}</div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default App
