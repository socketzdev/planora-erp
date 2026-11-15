import type { ReactNode } from "react"
import { LayoutDashboard, Building2, Wallet, BarChart3, Store, Settings2, HelpCircle } from "lucide-react"
import type { Section } from "@/components/app-shell"

export type SidebarNavItem = {
  title: string
  section?: Section
  icon: ReactNode
  disabled?: boolean
}
export type SidebarNavGroup = { label?: string; items: SidebarNavItem[] }

export const navGroups: SidebarNavGroup[] = [
  { items: [
    { title: "Visão geral", section: "overview", icon: <LayoutDashboard className="size-4" /> },
  ] },
  { label: "Negócios", items: [
    { title: "Empresas", section: "companies", icon: <Building2 className="size-4" /> },
    { title: "Financeiro", icon: <Wallet className="size-4" />, disabled: true },
    { title: "Relatórios", icon: <BarChart3 className="size-4" />, disabled: true },
  ] },
  { label: "Plataforma", items: [
    { title: "Planora Food", icon: <Store className="size-4" />, disabled: true },
    { title: "Configurações", icon: <Settings2 className="size-4" />, disabled: true },
  ] },
  { label: "Suporte", items: [
    { title: "Ajuda e suporte", icon: <HelpCircle className="size-4" />, disabled: true },
  ] },
]
