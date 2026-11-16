import { ChevronRight } from "lucide-react"
import {
  Collapsible, CollapsibleContent, CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  SidebarGroup, SidebarGroupLabel, SidebarMenu,
  SidebarMenuAction, SidebarMenuButton, SidebarMenuItem,
  SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem,
} from "@/components/ui/sidebar"
import type { SidebarNavGroup } from "@/components/app-shared"
import type { Section } from "@/components/app-shell"

export function NavGroup({
  label, items, pathname, onNavigate, onCreate,
}: SidebarNavGroup & {
  pathname: Section
  onNavigate: (section: Section) => void
  onCreate: () => void
}) {
  return (
    <SidebarGroup className="px-2 py-1.5">
      {label && (
        <SidebarGroupLabel className="h-8 px-2.5 text-[11px] font-medium text-sidebar-foreground/60">
          {label}
        </SidebarGroupLabel>
      )}
      <SidebarMenu className="gap-0.5">
        {items.map(item => {
          const isActive = item.section === pathname
          const menuButton = (
            <SidebarMenuButton
              tooltip={item.disabled ? item.title + " · Em breve" : item.title}
              isActive={isActive}
              disabled={item.disabled}
              aria-current={isActive ? "page" : undefined}
              onClick={() => { if (item.section) onNavigate(item.section) }}
              className="h-8 rounded-lg px-2.5 text-[12px] font-medium text-sidebar-foreground/85 data-[active=true]:bg-[#e5e6e5] data-[active=true]:font-semibold data-[active=true]:text-[#202422] hover:bg-sidebar-accent hover:text-sidebar-foreground"
            >
              {item.icon}
              <span>{item.title}</span>
              {item.disabled && <span className="sr-only">Em breve</span>}
            </SidebarMenuButton>
          )

          return item.subItems?.length ? (
            <Collapsible
              key={item.title}
              asChild
              defaultOpen={false}
              className="group/collapsible"
            >
              <SidebarMenuItem>
                {menuButton}
                <CollapsibleTrigger asChild>
                  <SidebarMenuAction
                    aria-label={"Expandir opções de " + item.title}
                    title={"Expandir opções de " + item.title}
                    className="right-1.5 top-1.5 size-5 rounded-md [&[data-state=open]>svg]:rotate-90"
                  >
                    <ChevronRight className="size-3.5 transition-transform duration-200" />
                  </SidebarMenuAction>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <SidebarMenuSub className="my-1">
                    {item.subItems.map(child => (
                      <SidebarMenuSubItem key={child.title}>
                        <SidebarMenuSubButton asChild
                          isActive={child.section === pathname && child.title === "Todas as empresas"}
                          className="h-7 rounded-md text-[12px]"
                        >
                          <button type="button" onClick={() => {
                            if (child.action === "create") onCreate()
                            else if (child.section) onNavigate(child.section)
                          }}>
                            <span>{child.title}</span>
                          </button>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                    ))}
                  </SidebarMenuSub>
                </CollapsibleContent>
              </SidebarMenuItem>
            </Collapsible>
          ) : (
            <SidebarMenuItem key={item.title}>{menuButton}</SidebarMenuItem>
          )
        })}
      </SidebarMenu>
    </SidebarGroup>
  )
}
