import { useState } from "react"
import { Link, NavLink, Outlet, useLocation } from "react-router-dom"
import {
  BookOpen,
  Building2,
  ClipboardList,
  LayoutDashboard,
  Menu,
  Settings2,
  Sparkles,
  UtensilsCrossed,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { AssistantPanel } from "@/components/shared/assistant-panel"

const groups = [
  {
    label: "GESTÃO",
    links: [
      { label: "Visão geral", to: "/overview", icon: LayoutDashboard },
      { label: "Empresas", to: "/companies", icon: Building2 },
    ],
  },
  {
    label: "PLANORA FOOD",
    links: [
      { label: "Mesas", to: "/food", icon: UtensilsCrossed },
      { label: "Comandas", to: "/orders", icon: ClipboardList },
    ],
  },
  {
    label: "SISTEMA",
    links: [{ label: "Configurações", to: "/settings", icon: Settings2 }],
  },
]

const titles: Record<string, string> = {
  "/overview": "Visão geral",
  "/companies": "Empresas",
  "/food": "Mesas",
  "/orders": "Comandas",
  "/settings": "Configurações",
}

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col bg-white">
      <Link
        className="flex items-center gap-3 px-6 py-6"
        to="/overview"
        onClick={onNavigate}
        aria-label="Planora, início"
      >
        <span className="flex size-9 items-center justify-center rounded-xl bg-[#eaf6e7] text-[#4b9252]">
          <span className="size-4 rounded-[5px] border-[3px] border-current" />
        </span>
        <span className="text-[19px] font-semibold tracking-[-0.07em] text-[#191d19]">planora</span>
        <span className="ml-auto rounded-full border border-[#e9ebea] px-2 py-0.5 text-[10px] font-medium text-[#818785]">
          beta
        </span>
      </Link>

      <div className="flex-1 space-y-7 px-3 pt-5">
        {groups.map((group) => (
          <div key={group.label}>
            <p className="px-3 pb-2.5 text-[10px] font-semibold tracking-[0.13em] text-[#969c98]">
              {group.label}
            </p>
            <nav aria-label={group.label} className="space-y-1">
              {group.links.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={onNavigate}
                  className="planora-sidebar-link flex h-10 items-center gap-3 rounded-xl px-3 text-[13px] font-medium text-[#737a76]"
                >
                  {({ isActive }) => (
                    <span
                      data-active={isActive}
                      className="planora-sidebar-link -mx-3 flex h-10 w-[calc(100%+24px)] items-center gap-3 rounded-xl px-3"
                    >
                      <Icon className="size-[17px] shrink-0" strokeWidth={1.8} />
                      {label}
                    </span>
                  )}
                </NavLink>
              ))}
            </nav>
          </div>
        ))}
      </div>

      <div className="border-t border-[#edf0ed] px-4 py-4">
        <div className="rounded-2xl bg-[#f8f9f8] p-3.5">
          <div className="mb-1.5 flex items-center gap-2 text-[12px] font-semibold text-[#4f5b51]">
            <BookOpen className="size-3.5" />
            Base em reconstrução
          </div>
          <p className="text-[11px] leading-5 text-[#858d86]">
            Ambiente demonstrativo local. Sem backend de produção.
          </p>
        </div>
      </div>
    </div>
  )
}

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [assistantOpen, setAssistantOpen] = useState(false)
  const location = useLocation()
  const title = titles[location.pathname] ?? "Planora"

  return (
    <div className="min-h-screen bg-[#fbfbfc] text-[#222722]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[244px] border-r border-[#eceeed] lg:block">
        <Navigation />
      </aside>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-[270px] p-0">
          <SheetTitle className="sr-only">Navegação Planora</SheetTitle>
          <SheetDescription className="sr-only">
            Acesse as páginas da plataforma.
          </SheetDescription>
          <Navigation onNavigate={() => setMenuOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="min-h-screen lg:pl-[244px]">
        <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between gap-3 border-b border-[#eeefef] bg-white/95 px-4 backdrop-blur-sm sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              aria-label="Abrir navegação"
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMenuOpen(true)}
            >
              <Menu className="size-5" />
            </Button>
            <span className="hidden text-[12px] text-[#a0a5a1] sm:inline">Plataforma</span>
            <span className="hidden text-[#d8ddda] sm:inline">/</span>
            <span className="truncate text-[13px] font-semibold text-[#303630]">{title}</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full bg-[#f5f7f5] px-3 py-1.5 text-[11px] font-medium text-[#788579] sm:flex">
              <span className="size-1.5 rounded-full bg-[#87bf83]" />
              Demonstração local
            </span>
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl border-[#e7eae7]"
              onClick={() => setAssistantOpen(true)}
            >
              <Sparkles className="size-4 text-[#679a66]" />
              <span className="hidden sm:inline">Assistente</span>
            </Button>
            <span aria-label="Perfil de demonstração" className="flex size-9 shrink-0 items-center justify-center rounded-full border border-[#e5e9e5] bg-[#eef3ef] text-xs font-semibold text-[#6f806f]">
              P
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1480px] px-4 pb-16 pt-8 sm:px-8 sm:pt-10">
          <Outlet />
        </main>
      </div>

      <AssistantPanel open={assistantOpen} onOpenChange={setAssistantOpen} />
    </div>
  )
}
