import * as React from "react"
import { cn } from "@/lib/utils"

function Sidebar({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sidebar" className={cn("flex h-full min-h-0 flex-col bg-white text-foreground", className)} {...props} />
}
function SidebarHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sidebar-header" className={cn("shrink-0", className)} {...props} />
}
function SidebarContent({ className, ...props }: React.ComponentProps<"nav">) {
  return <nav data-slot="sidebar-content" className={cn("min-h-0 flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)} {...props} />
}
function SidebarGroup({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sidebar-group" className={cn("space-y-1", className)} {...props} />
}
function SidebarGroupLabel({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sidebar-group-label" className={cn("px-3 text-[10px] font-medium uppercase tracking-wider text-muted-foreground", className)} {...props} />
}
function SidebarMenu({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sidebar-menu" className={cn("space-y-1", className)} {...props} />
}
function SidebarMenuButton({ isActive = false, className, ...props }: React.ComponentProps<"button"> & { isActive?: boolean }) {
  return <button type="button" data-slot="sidebar-menu-button" data-active={isActive}
    className={cn(
      "flex h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:cursor-not-allowed",
      isActive ? "bg-[#18231d] text-white shadow-[0_4px_9px_rgba(18,31,23,.13)]" :
        "text-[#5e6b62] hover:bg-[#f5f7f5] hover:text-[#1a281e] disabled:text-[#b2bcb4] disabled:hover:bg-transparent",
      className,
    )}
    {...props} />
}
function SidebarFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sidebar-footer" className={cn("mt-auto shrink-0", className)} {...props} />
}
export {
  Sidebar, SidebarHeader, SidebarContent, SidebarGroup, SidebarGroupLabel,
  SidebarMenu, SidebarMenuButton, SidebarFooter,
}
