export type Company = {
  id: string
  name: string
  slug: string
  phone: string
  status: "demonstration"
  createdAt: string
}

export type Product = {
  id: string
  name: string
  category: "Pratos" | "Bebidas" | "Acompanhamentos"
  priceCents: number
}

export type DiningTable = {
  id: string
  name: string
  seats: number
}

export type OrderItem = {
  productId: string
  quantity: number
  unitPriceCents: number
}

export type Order = {
  id: string
  tableId: string
  status: "open" | "closed"
  items: OrderItem[]
  createdAt: string
  closedAt?: string
}

export type CompanyInput = {
  name: string
  slug: string
  phone: string
}

export type CreateCompanyResult =
  | { ok: true; company: Company }
  | { ok: false; message: string }
