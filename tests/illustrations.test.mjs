import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

test("ilustrações do Superadmin são SVGs locais e seguros", () => {
  for (const name of ["empty-growth", "empty-companies"]) {
    const svg = readFileSync(new URL(`../public/illustrations/${name}.svg`, import.meta.url), "utf8")
    assert.match(svg, /<svg\b/i)
    assert.doesNotMatch(svg, /<script\b|<foreignObject\b|onload=|xlink:href=["']https?:/i)
  }
  const license = readFileSync(new URL("../public/illustrations/LICENSE-flowbite.txt", import.meta.url), "utf8")
  assert.match(license, /MIT License/)
})

test("ilustrações aparecem somente nos estados vazios dos componentes", () => {
  const growth = readFileSync(new URL("../src/components/conversation-volume-chart.tsx", import.meta.url), "utf8")
  const companies = readFileSync(new URL("../src/components/recent-conversations.tsx", import.meta.url), "utf8")
  assert.match(growth, /total > 0\s*\?\s*\(/)
  assert.match(growth, /illustrations\/empty-growth\.svg/)
  assert.match(companies, /!query && companies\.length === 0/)
  assert.match(companies, /illustrations\/empty-companies\.svg/)
})
