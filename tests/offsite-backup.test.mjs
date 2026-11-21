import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../server/db.mjs'
import { restoreEncryptedBackup } from '../server/backup.mjs'
import { runOffsiteBackup, validateOffsiteConfiguration } from '../scripts/backup-offsite.mjs'

const key=()=>randomBytes(32).toString('hex')
async function fixture(t) {
  const root=await mkdtemp(join(tmpdir(),'planora-offsite-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const path=join(root,'source.sqlite')
  const db=openDatabase(path)
  db.exec('CREATE TABLE proof(value TEXT NOT NULL)')
  db.prepare('INSERT INTO proof(value) VALUES(?)').run('remote-restore-proof')
  db.close()
  const env={NODE_ENV:'test',APP_ORIGIN:'http://localhost:5173',
    MFA_ENCRYPTION_KEY:key(),BACKUP_ENCRYPTION_KEY:key(),
    AUTH_DATABASE_PATH:path,BACKUP_DIRECTORY:join(root,'backups'),
    BACKUP_OFFSITE_REMOTE:'my-remote:planora-archives'}
  return {root,env}
}
test('offsite archive is encrypted, copied, remotely byte-verified and restorable',async t=>{
  const {root,env}=await fixture(t)
  const remote=join(root,'remote')
  await mkdir(remote)
  const calls=[]
  const invoke=async(bin,args)=>{
    assert.equal(bin,'rclone')
    calls.push(args[0])
    if(args[0]==='copyto') {
      assert.ok(args.includes('--immutable'))
      await copyFile(args[1],join(remote,args[2].split('/').at(-1)))
    } else if(args[0]==='check') {
      assert.ok(args.includes('--download'))
      const file=args[args.indexOf('--include')+1].replace(/^\//, '')
      assert.deepEqual(await readFile(join(args[1],file)),await readFile(join(remote,file)))
      return file + '\n'
    } else throw new Error('Unknown command')
  }
  const result=await runOffsiteBackup(env,invoke)
  assert.deepEqual(calls,['copyto','check'])
  assert.equal(result.verified,true)
  const encrypted=join(remote,result.filename)
  assert.equal((await readFile(encrypted)).includes(Buffer.from('remote-restore-proof')),false)
  const output=join(root,'restored.sqlite')
  await restoreEncryptedBackup(encrypted,output,Buffer.from(env.BACKUP_ENCRYPTION_KEY,'hex'))
  const restored=openDatabase(output)
  assert.equal(restored.prepare('SELECT value FROM proof').get().value,'remote-restore-proof')
  restored.close()
})
test('missing remote, unsafe paths and reused keys fail before any upload',async t=>{
  const {env}=await fixture(t)
  for(const change of [
    {BACKUP_OFFSITE_REMOTE:''},
    {BACKUP_OFFSITE_REMOTE:'-invalid:folder'},
    {BACKUP_OFFSITE_REMOTE:'store:../private'},
    {BACKUP_OFFSITE_REMOTE:'store:/absolute'},
    {BACKUP_ENCRYPTION_KEY:env.MFA_ENCRYPTION_KEY},
    {BACKUP_ENCRYPTION_KEY:'not-a-key'}])
    assert.throws(()=>validateOffsiteConfiguration({...env,...change}))
})
test('failed remote verification is not reported as a successful backup',async t=>{
  const {env}=await fixture(t)
  let checks=0
  await assert.rejects(runOffsiteBackup(env,async(_bin,args)=>{
    if(args[0]==='check') {checks++;throw new Error('remote mismatch')}
  }),/remote mismatch/)
  assert.equal(checks,1)
})

test('offsite backup rejects a successful check that matched no archive or a different path', async t => {
  const { env } = await fixture(t)
  for (const report of ['', 'nested/another.encrypted\n']) {
    await assert.rejects(runOffsiteBackup(env, async (_bin, args) => {
      if (args[0] === 'check') return report
    }), /arquivo esperado/)
  }
})

