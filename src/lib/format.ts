import type { Order } from "@/lib/domain"

const moneyFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
})

export function formatMoney(cents: number): string {
  return moneyFormatter.format(cents / 100)
}

export function orderTotalCents(order: Pick<Order, "items">): number {
  return order.items.reduce((total, item) => total + item.quantity * item.unitPriceCents, 0)
}

export function normalizeSlug(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
}

export function validateCompanyInput(input: {
  name: string
  slug: string
  phone: string
}): string | null {
  if (input.name.trim().length < 3) return "Informe um nome com pelo menos 3 caracteres."
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)) {
    return "O identificador deve conter letras minúsculas, números ou hífens."
  }
  if (input.slug.length < 3 || input.slug.length > 48) {
    return "O identificador deve ter entre 3 e 48 caracteres."
  }
  if (input.phone.replace(/\D/g, "").length < 10) {
    return "Informe um telefone válido com DDD."
  }
  return null
}
