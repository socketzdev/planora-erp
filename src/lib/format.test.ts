import { describe, expect, it } from "vitest"

import { formatMoney, normalizeSlug, orderTotalCents, validateCompanyInput } from "@/lib/format"

describe("regras puras do modo demonstração", () => {
  it("soma valores em centavos sem arredondamento intermediário", () => {
    expect(
      orderTotalCents({
        items: [
          { productId: "a", quantity: 2, unitPriceCents: 1090 },
          { productId: "b", quantity: 3, unitPriceCents: 150 },
        ],
      }),
    ).toBe(2630)
  })

  it("formata moeda em português brasileiro", () => {
    expect(formatMoney(2630)).toContain("26,30")
  })

  it("normaliza identificadores", () => {
    expect(normalizeSlug("  Café São João! ")).toBe("cafe-sao-joao")
  })

  it("rejeita empresas inválidas", () => {
    expect(validateCompanyInput({ name: "A", slug: "a", phone: "1" })).not.toBeNull()
    expect(
      validateCompanyInput({
        name: "Café Aurora",
        slug: "cafe-aurora",
        phone: "(11) 99999-0000",
      }),
    ).toBeNull()
  })
})
