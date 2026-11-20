import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, lstatSync, mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../server/db.mjs'

test('SEC-FS-WAL: reopening an existing legacy SQLite database repairs old WAL and SHM mode',t=>{
  const dir=mkdtempSync(join(tmpdir(),'planora-oldwal-'))
  chmodSync(dir,0o755)
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'data.sqlite')
  const first=openDatabase(path)
  t.after(()=>first.close())
  first.exec('CREATE TABLE wal_probe (id INTEGER PRIMARY KEY, secret TEXT)')
  first.prepare('INSERT INTO wal_probe(secret) VALUES(?)').run('private-val')
  // Keep the first connection open so SQLite does not remove the live WAL/SHM.
  const files=[path,path+'-wal',path+'-shm']
  for(const p of files){assert.ok(statSync(p).isFile());chmodSync(p,0o644)}
  const second=openDatabase(path)
  try {
    for(const p of files){
      const mode=statSync(p).mode & 0o777
      assert.equal(mode & 0o077,0,p+' must not retain world/group read bits, got '+mode.toString(8))
    }
  } finally {second.close()}
})

test('SEC-FS-WAL: opening SQLite must reject preexisting symlink WAL before SQLite reads it', t=>{
  const dir=mkdtempSync(join(tmpdir(),'planora-wal-link-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'database.sqlite'),marker=join(dir,'sentinel.txt')
  const db=openDatabase(path)
  db.exec('CREATE TABLE q(id)')
  db.close()
  writeFileSync(marker,'do-not-touch')
  symlinkSync(marker,path+'-wal')
  assert.equal(lstatSync(path+'-wal').isSymbolicLink(),true)
  assert.throws(()=>openDatabase(path),/ELOOP|symbolic link|symlink/i)
})
