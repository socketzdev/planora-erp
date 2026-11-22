import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source=async path=>readFile(new URL('../../'+path,import.meta.url),'utf8')

test('the offline service worker caches static shell only, not authenticated API',async()=>{
  const worker=await source('public/food-sw.js')
  assert.match(worker,/request\.method!=="GET"/)
  assert.match(worker,/url\.pathname\.startsWith\("\/api\/"\)/)
  assert.match(worker,/ASSET\.test\(url\.pathname\)/)
  assert.doesNotMatch(worker,/caches\.open.*planora_session/)
})

test('Food receipt clearly identifies non-fiscal tickets and requires physical confirmation',async()=>{
  const print=await source('server/food-print.mjs')
  const dialog=await source('src/components/food/owner-print.tsx')
  assert.match(print,/NAO FISCAL/)
  assert.match(print,/print\.confirmed_manually/)
  assert.match(print,/status='uncertain'/)
  assert.match(dialog,/Saiu no papel/)
  assert.match(dialog,/NÃO É NOTA FISCAL/)
  assert.doesNotMatch(print,/chave_de_acesso|accessKeyNfce/i)
})

test('waiter confirmation, idempotency and local persistence are explicit',async()=>{
  const waiter=await source('src/components/food/waiter-panel.tsx')
  const offline=await source('src/lib/food/offline.ts')
  assert.match(waiter,/Conferi a mesa, o nome e os itens/)
  assert.match(waiter,/send\(orderReview\.command\)/)
  assert.match(offline,/indexedDB\.open/)
  assert.match(offline,/await discardFoodCommand\(command\.id\)/)
  assert.match(offline,/synchronizeFoodCommands/)
  assert.doesNotMatch(offline,/sessionToken|passwordHash|localStorage\.setItem\([^\n]+password/i)
})
