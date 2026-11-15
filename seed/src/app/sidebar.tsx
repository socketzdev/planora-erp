import { useState } from "react"
import { CircleHelp, Menu, PanelLeftClose, PanelLeftOpen, Sparkles, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  foodNavigation,
  platformNavigation,
  type NavItem,
  type Screen,
} from "@/lib/planora"

type Props = {
  active: Screen
  onNavigate: (screen: Screen) => void
  onOpenAssistant: () => void
}

function NavigationGroup({
  label,
  items,
  active,
  onNavigate,
}: {
  label: string
  items: NavItem[]
  active: Screen
  onNavigate: (screen: Screen) => void
}) {
  return (
    <div className="space-y-1">
      <p className="px-3 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/70">
        {label}
      </p>
      {items.map(({ id, label: itemLabel, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-current={active === id ? "page" : undefined}
          onClick={() => onNavigate(id)}
          className={[
            "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] transition-colors",
            active === id
              ? "bg-neutral-100 font-semibold text-neutral-950"
              : "font-medium text-muted-foreground hover:bg-neutral-50 hover:text-foreground",
          ].join(" ")}
        >
          <Icon className="size-[17px] shrink-0" strokeWidth={1.8} />
          <span>{itemLabel}</span>
          {active === id && <span className="ml-auto size-1.5 rounded-full bg-[#6caa70]" />}
        </button>
      ))}
    </div>
  )
}

export function AppSidebar({ active, onNavigate, onOpenAssistant }: Props) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)

  const go = (screen: Screen) => {
    onNavigate(screen)
    setMobileOpen(false)
  }

  return (
    <>
      <div className="fixed left-4 top-4 z-30 lg:hidden">
        <Button
          size="icon"
          variant="outline"
          aria-label="Abrir menu"
          onClick={() => setMobileOpen(true)}
          className="rounded-xl bg-white shadow-sm"
        >
          <Menu className="size-4" />
        </Button>
      </div>
      {mobileOpen && (
        <button
          type="button"
          aria-label="Fechar menu"
          className="fixed inset-0 z-40 bg-black/20 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        className={[
          "planora-sidebar fixed inset-y-0 left-0 z-50 flex flex-col border-r border-neutral-100 bg-white transition-transform lg:sticky lg:top-0 lg:z-10 lg:h-svh lg:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
          collapsed ? "lg:w-[78px]" : "lg:w-[254px]",
        ].join(" ")}
      >
        <div className="flex h-[82px] items-center gap-3 px-6">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-[12px] bg-[#161a16] text-lg font-semibold tracking-tight text-white">
            p<span className="text-[#a2d6a3]">.</span>
          </div>
          {!collapsed && <div className="leading-none"><div className="text-[17px] font-bold tracking-[-0.055em]">planora</div><div className="mt-1 text-[10px] font-medium tracking-wide text-muted-foreground">Workspace</div></div>}
          <Button size="icon" variant="ghost" className="ml-auto lg:hidden" aria-label="Fechar menu" onClick={() => setMobileOpen(false)}><X className="size-4" /></Button>
        </div>
        {!collapsed ? (
          <>
            <div className="mx-4 flex items-center gap-2 rounded-xl border border-neutral-100 bg-[#fafafa] px-3 py-3">
              <span className="flex size-8 items-center justify-center rounded-lg bg-white text-xs font-bold shadow-sm">BA</span>
              <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">Bistrô Aurora</p><p className="text-[11px] text-muted-foreground">Plano Profissional</p></div>
              <span className="size-1.5 rounded-full bg-emerald-500" />
            </div>
            <nav className="planora-nav flex-1 overflow-y-auto px-4 pb-5">
              <NavigationGroup label="Planora Food" items={foodNavigation} active={active} onNavigate={go} />
              <NavigationGroup label="Plataforma" items={platformNavigation} active={active} onNavigate={go} />
            </nav>
          </>
        ) : (
          <div className="flex-1 space-y-2 px-4">
            {[...foodNavigation, ...platformNavigation].map(({ id, icon: Icon, label }) => (
              <Button key={id} size="icon" variant={active === id ? "secondary" : "ghost"} title={label} aria-label={label} className="size-11 rounded-xl" onClick={() => go(id)}><Icon className="size-4" /></Button>
            ))}
          </div>
        )}
        <div className="p-4">
          {!collapsed && <Separator className="mb-4" />}
          <Button variant="ghost" className="mb-1 w-full justify-start gap-3 rounded-xl text-muted-foreground" onClick={onOpenAssistant}>
            <Sparkles className="size-4 text-[#5f9f66]" />{!collapsed && "Assistente Planora"}
          </Button>
          <Button variant="ghost" className="w-full justify-start gap-3 rounded-xl text-muted-foreground" title="Ajuda">
            <CircleHelp className="size-4" />{!collapsed && "Central de ajuda"}
          </Button>
          <Button size="icon" variant="ghost" className="mt-3 hidden text-muted-foreground lg:flex" aria-label={collapsed ? "Expandir menu" : "Recolher menu"} onClick={() => setCollapsed((value) => !value)}>
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </Button>
        </div>
      </aside>
    </>
  )
}
