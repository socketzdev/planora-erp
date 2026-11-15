import { SidebarGroup, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar"
import type { SidebarNavGroup } from "@/components/app-shared"
import type { Section } from "@/components/app-shell"

export function NavGroup({ label, items, pathname, onNavigate }: SidebarNavGroup & {
  pathname: Section
  onNavigate: (section: Section) => void
}) {
  return (
    <SidebarGroup className="py-2">
      {label && <SidebarGroupLabel className="text-[11px] text-muted-foreground">{label}</SidebarGroupLabel>}
      <SidebarMenu className="gap-1">
        {items.map(item => {
          const isActive = item.section === pathname
          return (
            <SidebarMenuItem key={item.title}>
              <SidebarMenuButton tooltip={item.title} isActive={isActive} disabled={!item.section}
                aria-current={isActive ? "page" : undefined}
                onClick={() => { if (item.section) onNavigate(item.section) }}
                className="h-9 text-[13px] data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold data-[active=true]:text-sidebar-accent-foreground">
                {item.icon}
                <span>{item.title}</span>
                {!item.section && <span className="ml-auto text-[10px] text-muted-foreground group-data-[collapsible=icon]:hidden">Em breve</span>}
              </SidebarMenuButton>
            </SidebarMenuItem>
          )
        })}
      </SidebarMenu>
    </SidebarGroup>
  )
}
