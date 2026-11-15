import type { Company, DiningTable, Order, Product } from "@/lib/domain"

export const demoCompanies: Company[] = [
  {
    id: "demo-company-1",
    name: "Restaurante Exemplo",
    slug: "restaurante-exemplo",
    phone: "(11) 99999-0000",
    status: "demonstration",
    createdAt: "2026-11-01T12:00:00.000Z",
  },
]

export const demoTables: DiningTable[] = Array.from({ length: 12 }, (_, index) => ({
  id: `mesa-${index + 1}`,
  name: `Mesa ${String(index + 1).padStart(2, "0")}`,
  seats: index % 4 === 0 ? 6 : index % 3 === 0 ? 2 : 4,
}))

export const demoProducts: Product[] = [
  { id: "pizza", name: "Pizza margherita", category: "Pratos", priceCents: 5490 },
  { id: "burger", name: "Hambúrguer artesanal", category: "Pratos", priceCents: 3290 },
  { id: "salada", name: "Salada da casa", category: "Pratos", priceCents: 2490 },
  { id: "fritas", name: "Batata frita", category: "Acompanhamentos", priceCents: 1890 },
  { id: "refri", name: "Refrigerante", category: "Bebidas", priceCents: 790 },
  { id: "suco", name: "Suco natural", category: "Bebidas", priceCents: 1190 },
  { id: "agua", name: "Água mineral", category: "Bebidas", priceCents: 450 },
]

export const demoOrders: Order[] = [
  {
    id: "demo-order-1",
    tableId: "mesa-3",
    status: "open",
    createdAt: "2026-11-15T12:00:00.000Z",
    items: [
      { productId: "burger", quantity: 2, unitPriceCents: 3290 },
      { productId: "refri", quantity: 2, unitPriceCents: 790 },
    ],
  },
]

export function freshDemoState() {
  return {
    companies: demoCompanies.map((company) => ({ ...company })),
    orders: demoOrders.map((order) => ({
      ...order,
      items: order.items.map((item) => ({ ...item })),
    })),
  }
}
