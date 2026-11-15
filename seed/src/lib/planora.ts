import type { LucideIcon } from "lucide-react"
import {
  ChartNoAxesCombined,
  ClipboardList,
  ContactRound,
  CreditCard,
  LayoutDashboard,
  Package,
  Settings2,
  Store,
  Table2,
} from "lucide-react"

export type Screen =
  | "overview"
  | "tables"
  | "orders"
  | "products"
  | "customers"
  | "reports"
  | "companies"
  | "plans"
  | "settings"

export type NavItem = {
  id: Screen
  label: string
  icon: LucideIcon
}

export const foodNavigation: NavItem[] = [
  { id: "overview", label: "Visão geral", icon: LayoutDashboard },
  { id: "tables", label: "Mesas", icon: Table2 },
  { id: "orders", label: "Pedidos", icon: ClipboardList },
  { id: "products", label: "Produtos", icon: Package },
  { id: "customers", label: "Clientes", icon: ContactRound },
  { id: "reports", label: "Relatórios", icon: ChartNoAxesCombined },
]

export const platformNavigation: NavItem[] = [
  { id: "companies", label: "Empresas", icon: Store },
  { id: "plans", label: "Planos", icon: CreditCard },
  { id: "settings", label: "Configurações", icon: Settings2 },
]

export type Company = {
  id: string
  name: string
  phone: string
  status: "Ativa" | "Em implantação"
  plan: "Essencial" | "Profissional"
}

export const initialCompanies: Company[] = [
  { id: "PL-001", name: "Bistrô Aurora", phone: "(11) 99999-1401", status: "Ativa", plan: "Profissional" },
  { id: "PL-002", name: "Casa do Café", phone: "(16) 99999-2452", status: "Ativa", plan: "Essencial" },
  { id: "PL-003", name: "Mercado do Bairro", phone: "(17) 99999-3873", status: "Em implantação", plan: "Essencial" },
]

export type FoodTable = {
  number: number
  seats: number
  status: "Livre" | "Ocupada" | "Reservada"
  total?: number
}

export const initialTables: FoodTable[] = [
  { number: 1, seats: 4, status: "Ocupada", total: 126.9 },
  { number: 2, seats: 2, status: "Livre" },
  { number: 3, seats: 4, status: "Ocupada", total: 82.5 },
  { number: 4, seats: 6, status: "Reservada" },
  { number: 5, seats: 2, status: "Livre" },
  { number: 6, seats: 4, status: "Livre" },
  { number: 7, seats: 6, status: "Ocupada", total: 214.2 },
  { number: 8, seats: 2, status: "Livre" },
  { number: 9, seats: 4, status: "Livre" },
  { number: 10, seats: 4, status: "Reservada" },
  { number: 11, seats: 2, status: "Livre" },
  { number: 12, seats: 6, status: "Ocupada", total: 64.0 },
]

export const demoOrders = [
  { code: "#PD-1084", customer: "Mesa 01", summary: "2 pizzas, 2 bebidas", total: 126.9, status: "Em preparo" },
  { code: "#PD-1083", customer: "Mesa 07", summary: "3 pratos, 1 bebida", total: 214.2, status: "Em preparo" },
  { code: "#PD-1082", customer: "Mesa 03", summary: "1 pizza, 1 bebida", total: 82.5, status: "Entregue" },
  { code: "#PD-1081", customer: "Balcão", summary: "2 cafés", total: 24.0, status: "Finalizado" },
] as const

export const demoProducts = [
  { name: "Pizza Margherita", category: "Pizzas", price: 58, available: true },
  { name: "Pizza Calabresa", category: "Pizzas", price: 62, available: true },
  { name: "Refrigerante lata", category: "Bebidas", price: 8.5, available: true },
  { name: "Suco natural", category: "Bebidas", price: 13, available: false },
] as const

export const demoCustomers = [
  { name: "Mariana Costa", initials: "MC", phone: "(16) 99999-1203", orders: 18 },
  { name: "Lucas Almeida", initials: "LA", phone: "(16) 99999-6542", orders: 9 },
  { name: "Ana Ferreira", initials: "AF", phone: "(16) 99999-4702", orders: 6 },
] as const

export const currency = (amount: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(amount)
