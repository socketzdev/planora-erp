import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkFileMap } from '../scripts/check-file-map.mjs'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

function runChecker(root) {
  return new Promise(resolve => {
    execFile(process.execPath, [join(REPO_ROOT, 'scripts', 'check-file-map.mjs'), '--root', root],
      (error, stdout) => resolve({ code: error?.code ?? 0, stdout }))
  })
}

test('docs:check passa na árvore real do repositório', async () => {
  const result = checkFileMap(REPO_ROOT)
  assert.deepEqual(result.missingRefs, [])
  assert.deepEqual(result.unmapped, [])
  const run = await runChecker(REPO_ROOT)
  assert.equal(run.code, 0)
  assert.match(run.stdout, /docs:check OK/)
})

test('docs:check reprova referência inexistente e arquivo sem mapa (fixture)', async t => {
  const root = mkdtempSync(join(tmpdir(), 'planora-filemap-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'docs'), { recursive: true })
  mkdirSync(join(root, 'server'), { recursive: true })
  writeFileSync(join(root, 'docs', 'FILE_MAP.md'),
    '# Mapa\n\n| Arquivo | Responsabilidade |\n|---|---|\n| `server/app.mjs` | Router |\n| `server/inexistente.mjs` | Não existe |\n')
  writeFileSync(join(root, 'docs', 'README.md'), '# Docs\n')
  writeFileSync(join(root, 'server', 'app.mjs'), 'export {}\n')
  writeFileSync(join(root, 'server', 'sem-mapa.mjs'), 'export {}\n')
  const result = checkFileMap(root)
  assert.deepEqual(result.missingRefs, ['server/inexistente.mjs'])
  assert.deepEqual(result.unmapped, ['server/sem-mapa.mjs'])
  const run = await runChecker(root)
  assert.equal(run.code, 1)
  assert.match(run.stdout, /server\/inexistente\.mjs/)
  assert.match(run.stdout, /server\/sem-mapa\.mjs/)
})
