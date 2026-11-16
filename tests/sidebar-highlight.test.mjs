import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

test("sidebar replaces old tip with a dismissible illustration and text", () => {
  const source = readFileSync(new URL("../src/components/app-sidebar.tsx", import.meta.url), "utf8")
  assert.match(source, /data-planora-sidebar-highlight/)
  assert.match(source, /\/illustrations\/sidebar-highlight\.webp/)
  assert.match(source, /Tudo em um só lugar/)
  assert.match(source, /Fechar cartão de apresentação/)
  assert.match(source, /onClick=\{dismissSidebarCard\}/)
  assert.doesNotMatch(source, /data-planora-sidebar-tip|>Dica</)
})

test("dismissed sidebar illustration stays hidden after refresh", () => {
  const source = readFileSync(new URL("../src/components/app-sidebar.tsx", import.meta.url), "utf8")
  assert.match(source, /localStorage\.getItem\(sidebarCardKey\)/)
  assert.match(source, /localStorage\.setItem\(sidebarCardKey, "1"\)/)
  assert.match(source, /showSidebarCard && \(/)
  assert.match(source, /SIDEBAR_CARD_DISMISSED_KEY \+ "\." \+ user\.id/)
  const blob = readFileSync(new URL("../public/illustrations/sidebar-highlight.webp", import.meta.url))
  assert.equal(blob.subarray(0, 4).toString(), "RIFF")
  assert.equal(blob.subarray(8, 12).toString(), "WEBP")
})
