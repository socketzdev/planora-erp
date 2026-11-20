import type { ReactNode } from "react"
import { LayoutDashboard, Building2, Wallet, BarChart3, Settings2, ShieldCheck, PlugZap, UsersRound } from "lucide-react"
import type { Section } from "@/components/app-shell"

export type SidebarSubItem = {
  title: string
  section?: Section
  action?: "create"
}

export type SidebarNavItem = {
  title: string
  section?: Section
  icon: ReactNode
  disabled?: boolean
  subItems?: SidebarSubItem[]
}

export type SidebarNavGroup = {
  label?: string
  items: SidebarNavItem[]
}

// Efferd 3 navigation architecture: overview, grouped navigation and
// an expandable business section. Only real Planora actions are clickable.
export const navGroups: SidebarNavGroup[] = [
  { items: [
    { title: "Visão geral", section: "overview", icon: <LayoutDashboard className="size-4" /> },
  ] },
  { label: "Negócios", items: [
    {
      title: "Empresas",
      section: "companies",
      icon: <Building2 className="size-4" />,
      subItems: [
        { title: "Todas as empresas", section: "companies" },
        { title: "Criar empresa", action: "create" },
      ],
    },
    { title: "Planos e assinaturas", section: "billing", icon: <Wallet className="size-4" /> },
    { title: "Relatórios", section: "reports", icon: <BarChart3 className="size-4" /> },
  ] },
  { label: "Organização", items: [
    { title: "Equipe administrativa", section: "team", icon: <UsersRound className="size-4" /> },
    { title: "Segurança", section: "security", icon: <ShieldCheck className="size-4" /> },
    { title: "Integrações", section: "integrations", icon: <PlugZap className="size-4" /> },
    { title: "Configurações", icon: <Settings2 className="size-4" />, disabled: true },
  ] },
]
