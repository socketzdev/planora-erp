import { BarChart3, Building2, House, Menu, Wallet } from "lucide-react"
import { useSidebar } from "@/components/ui/sidebar"
import type { Section, ShellProps } from "@/components/app-shell"

/**
 * iPhone-sized navigation only. The desktop sidebar, routes and actions stay
 * exactly as they were. "Mais" opens the existing, permission-aware sidebar.
 */
const tabs = [
  { section: "overview", label: "Início", Icon: House },
  { section: "companies", label: "Empresas", Icon: Building2 },
  { section: "reports", label: "Relatórios", Icon: BarChart3 },
  { section: "billing", label: "Financeiro", Icon: Wallet },
] as const

export function MobileTabBar({ activeSection, onNavigate }: Pick<ShellProps, "activeSection" | "onNavigate">) {
  const { openMobile, setOpenMobile } = useSidebar()
  const moreSelected = !tabs.some(tab => tab.section === activeSection)

  function navigate(section: Section) {
    setOpenMobile(false)
    onNavigate(section)
  }

  return (
    <nav
      data-planora-ios-tabbar="true"
      aria-label="Navegação principal do celular"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 md:hidden"
    >
      <div className="pointer-events-auto mx-auto flex max-w-[480px] items-stretch gap-0.5 rounded-[27px] border border-white/90 bg-white/90 p-1.5 shadow-[0_10px_35px_rgba(15,23,42,0.14)] backdrop-blur-2xl supports-[backdrop-filter]:bg-white/75">
        {tabs.map(({ section, label, Icon }) => {
          const selected = activeSection === section
          return (
            <button
              key={section}
              type="button"
              data-ios-tab={section}
              aria-label={label}
              aria-current={selected ? "page" : undefined}
              onClick={() => navigate(section)}
              className={
                "flex min-h-[51px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[20px] px-0.5 text-[10px] font-medium leading-tight transition-[color,transform] duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#25845a] active:scale-[0.97] " +
                (selected ? "text-[#137b4d]" : "text-[#787880]")
              }
            >
              <span data-ios-tab-icon="true" className="flex size-[29px] shrink-0 items-center justify-center rounded-[11px]">
                <Icon aria-hidden="true" className="size-[19px]" strokeWidth={selected ? 2.45 : 1.9} />
              </span>
              <span className="max-w-full truncate">{label}</span>
            </button>
          )
        })}
        <button
          type="button"
          data-ios-tab="more"
          aria-label="Mais seções"
          aria-expanded={openMobile}
          aria-current={moreSelected ? "page" : undefined}
          onClick={() => setOpenMobile(true)}
          className={
            "flex min-h-[51px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[20px] px-0.5 text-[10px] font-medium leading-tight transition-[color,transform] duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#25845a] active:scale-[0.97] " +
            (moreSelected ? "text-[#137b4d]" : "text-[#787880]")
          }
        >
          <span data-ios-tab-icon="true" className="flex size-[29px] shrink-0 items-center justify-center rounded-[11px]">
            <Menu aria-hidden="true" className="size-[19px]" strokeWidth={moreSelected ? 2.45 : 1.9} />
          </span>
          <span>Mais</span>
        </button>
      </div>
    </nav>
  )
}
