import { create } from "zustand"
import { persist } from "zustand/middleware"

import type { Company, CompanyInput, CreateCompanyResult, Order } from "@/lib/domain"
import { demoProducts, freshDemoState } from "@/lib/fixtures"
import { validateCompanyInput } from "@/lib/format"

type DemoStore = {
  companies: Company[]
  orders: Order[]
  addCompany: (input: CompanyInput) => CreateCompanyResult
  addItem: (tableId: string, productId: string) => void
  removeItem: (tableId: string, productId: string) => void
  closeTable: (tableId: string) => void
  reset: () => void
}

const initialState = freshDemoState()

export const useDemoStore = create<DemoStore>()(
  persist(
    (set, get) => ({
      ...initialState,
      addCompany(input) {
        const name = input.name.trim()
        const slug = input.slug.trim()
        const phone = input.phone.trim()
        const error = validateCompanyInput({ name, slug, phone })
        if (error) return { ok: false, message: error }
        if (get().companies.some((company) => company.slug === slug)) {
          return { ok: false, message: "Esse identificador já está em uso." }
        }

        const company: Company = {
          id: crypto.randomUUID(),
          name,
          slug,
          phone,
          status: "demonstration",
          createdAt: new Date().toISOString(),
        }
        set((state) => ({ companies: [company, ...state.companies] }))
        return { ok: true, company }
      },
      addItem(tableId, productId) {
        const product = demoProducts.find((entry) => entry.id === productId)
        if (!product) return

        set((state) => {
          const openOrder = state.orders.find(
            (order) => order.tableId === tableId && order.status === "open",
          )

          if (!openOrder) {
            return {
              orders: [
                {
                  id: crypto.randomUUID(),
                  tableId,
                  status: "open" as const,
                  createdAt: new Date().toISOString(),
                  items: [{ productId, quantity: 1, unitPriceCents: product.priceCents }],
                },
                ...state.orders,
              ],
            }
          }

          return {
            orders: state.orders.map((order) => {
              if (order.id !== openOrder.id) return order
              const exists = order.items.some((item) => item.productId === productId)
              return {
                ...order,
                items: exists
                  ? order.items.map((item) =>
                      item.productId === productId
                        ? { ...item, quantity: Math.min(99, item.quantity + 1) }
                        : item,
                    )
                  : [...order.items, { productId, quantity: 1, unitPriceCents: product.priceCents }],
              }
            }),
          }
        })
      },
      removeItem(tableId, productId) {
        set((state) => ({
          orders: state.orders.map((order) =>
            order.tableId === tableId && order.status === "open"
              ? {
                  ...order,
                  items: order.items.flatMap((item) =>
                    item.productId !== productId
                      ? [item]
                      : item.quantity > 1
                        ? [{ ...item, quantity: item.quantity - 1 }]
                        : [],
                  ),
                }
              : order,
          ),
        }))
      },
      closeTable(tableId) {
        set((state) => ({
          orders: state.orders.map((order) =>
            order.tableId === tableId && order.status === "open" && order.items.length > 0
              ? { ...order, status: "closed" as const, closedAt: new Date().toISOString() }
              : order,
          ),
        }))
      },
      reset() {
        set(freshDemoState())
      },
    }),
    {
      name: "planora-demo-v1",
      version: 1,
      partialize: (state) => ({ companies: state.companies, orders: state.orders }),
    },
  ),
)
