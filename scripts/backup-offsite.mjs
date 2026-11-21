// Optional encrypted offsite backup. Never send raw SQLite data or plaintext snapshots.
import { randomBytes } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadLocalEnv, readConfig } from '../server/config.mjs'
import { createEncryptedBackup, verifyEncryptedBackup } from '../server/backup.mjs'

const REMOTE = /^[A-Za-z][A-Za-z0-9_-]{0,63}:[A-Za-z0-9][A-Za-z0-9/_-]{0,255}$/

export function validateOffsiteConfiguration(env) {
  const config = readConfig(env)
  const secret = env.BACKUP_ENCRYPTION_KEY
  if (typeof secret !== 'string' || !/^[a-f0-9]{64}$/i.test(secret))
    throw new Error('Configure BACKUP_ENCRYPTION_KEY com 64 caracteres hexadecimais')
  if (secret.toLowerCase() === env.MFA_ENCRYPTION_KEY?.toLowerCase())
    throw new Error('A chave de backup deve ser independente da chave de MFA')
  const remote = env.BACKUP_OFFSITE_REMOTE
  if (typeof remote !== 'string' || !REMOTE.test(remote) ||
      remote.split(':')[1].split('/').some(x => x === '.' || x === '..'))
    throw new Error('Configure BACKUP_OFFSITE_REMOTE como remoto:caminho, sem pontos ou caminhos absolutos')
  const directory = resolve(env.BACKUP_DIRECTORY || './backups')
  if (directory === config.databasePath || directory === resolve(config.databasePath, '..'))
    throw new Error('Use um diretório de backup separado do banco')
  return { config, key: Buffer.from(secret, 'hex'), remote, directory }
}

// No shell, interpolated commands, credential arguments or provider output in logs.
export function invokeRclone(binary, args) {
  return new Promise((resolveOutput, reject) => {
    execFile(binary, args, { shell: false, timeout: 600_000, maxBuffer: 64 * 1024 }, (error, stdout) => {
      if (error) {
        reject(new Error('Upload ou verificação do backup externo falhou'))
        return
      }
      resolveOutput(stdout)
    })
  })
}

export async function runOffsiteBackup(env, invoke = invokeRclone) {
  const {config,key,remote,directory} = validateOffsiteConfiguration(env)
  await mkdir(directory, {recursive:true, mode:0o700})
  const stamp = new Date().toISOString().replace(/[.:]/g, '-')
  const filename = 'planora-' + stamp + '-' + randomBytes(6).toString('hex') + '.encrypted'
  const archive = join(directory,filename)
  const saved = await createEncryptedBackup(config.databasePath,archive,key)
  await verifyEncryptedBackup(archive,key)
  // Do not overwrite another archive; verify actual remotely downloaded bytes.
  await invoke('rclone',['copyto',archive,remote+'/'+filename,'--immutable','--retries','3'])
  const matches = await invoke('rclone', [
    'check', directory, remote, '--include', '/' + filename, '--one-way', '--download', '--match', '-',
  ])
  if (typeof matches !== 'string' || matches.trim() !== filename)
    throw new Error('A verificação externa não confirmou o arquivo esperado')
  return {verified:true,filename,bytes:saved.bytes}
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  loadLocalEnv()
  runOffsiteBackup(process.env).then(result => {
    console.log('OFFSITE_BACKUP_VERIFIED',result.filename,result.bytes)
  }).catch(error => {
    console.error(error instanceof Error ? error.message : 'Falha no backup externo')
    process.exitCode=1
  })
}

