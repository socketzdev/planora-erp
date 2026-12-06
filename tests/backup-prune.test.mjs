import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pruneBackups } from '../server/backup.mjs'

const DAY_MS = 24 * 60 * 60 * 1000

async function seed(directory, specs) {
  for (const { name, ageDays } of specs) {
    const path = join(directory, name)
    await writeFile(path, 'fake-encrypted-backup')
    const mtime = new Date(Date.now() - ageDays * DAY_MS)
    await utimes(path, mtime, mtime)
  }
}

test('pruneBackups keeps the 14 newest and deletes older backups only after 30 days', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'planora-prune-test-'))
  t.after(async () => { await rm(directory, { recursive: true, force: true }) })
  const specs = []
  for (let age = 0; age < 14; age++) specs.push({ name: `planora-new-${String(age).padStart(2, '0')}.encrypted`, ageDays: age })
  specs.push({ name: 'planora-young-extra.encrypted', ageDays: 20 })
  specs.push({ name: 'planora-old-a.encrypted', ageDays: 40 })
  specs.push({ name: 'planora-old-b.encrypted', ageDays: 60 })
  await seed(directory, specs)
  await writeFile(join(directory, 'notes.txt'), 'do not touch')
  await writeFile(join(directory, 'planora-readme.txt'), 'not a backup file')
  const result = await pruneBackups(directory)
  assert.deepEqual(result.deleted.sort(), ['planora-old-a.encrypted', 'planora-old-b.encrypted'])
  assert.equal(result.kept, 15)
  assert.equal(result.skipped, 1)
  const remaining = await readdir(directory)
  assert.equal(remaining.includes('planora-old-a.encrypted'), false)
  assert.equal(remaining.includes('planora-old-b.encrypted'), false)
  assert.equal(remaining.includes('planora-young-extra.encrypted'), true)
  assert.equal(remaining.includes('notes.txt'), true)
  assert.equal(remaining.includes('planora-readme.txt'), true)
})

test('pruneBackups is a no-op for a missing directory or only-recent backups', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'planora-prune-empty-test-'))
  t.after(async () => { await rm(directory, { recursive: true, force: true }) })
  assert.deepEqual(await pruneBackups(join(directory, 'no-such-dir')),
    { directory: join(directory, 'no-such-dir'), kept: 0, deleted: [], skipped: 0 })
  await seed(directory, [
    { name: 'planora-recent-a.encrypted', ageDays: 1 },
    { name: 'planora-recent-b.encrypted', ageDays: 5 },
    { name: 'planora-recent-c.encrypted', ageDays: 29 },
  ])
  const result = await pruneBackups(directory)
  assert.deepEqual(result.deleted, [])
  assert.equal(result.kept, 3)
  assert.equal(result.skipped, 0)
  assert.equal((await readdir(directory)).length, 3)
})
