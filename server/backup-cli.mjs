import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { join, resolve } from 'node:path'
import { loadLocalEnv, readConfig } from './config.mjs'
import { createEncryptedBackup, pruneBackups, readBackupKey, verifyEncryptedBackup, restoreEncryptedBackup } from './backup.mjs'

async function main() {
  const [command, file, target] = process.argv.slice(2)
  if (command === 'setup') {
    if (!existsSync('.env')) throw new Error('Crie primeiro o .env com npm run auth:setup.')
    const source = readFileSync('.env', 'utf8')
    if (/^BACKUP_ENCRYPTION_KEY=/m.test(source)) throw new Error('Chave de backup já configurada.')
    const key = randomBytes(32).toString('hex')
    appendFileSync('.env', '\nBACKUP_ENCRYPTION_KEY=' + key + '\n', { mode: 0o600 })
    console.log('Chave independente de backup criada em .env. Faça uma cópia segura fora do servidor.')
    return
  }
  loadLocalEnv()
  const config = readConfig()
  const key = readBackupKey()
  if (command === 'create') {
    const stamp = new Date().toISOString().replace(/[.:]/g, '-')
    const destination = resolve(file || join(config.backupDirectory, 'planora-' + stamp + '.encrypted'))
    const result = await createEncryptedBackup(config.databasePath, destination, key)
    console.log('Backup criptografado criado e verificado:', result.path, '(' + result.bytes + ' bytes)')
  } else if (command === 'prune') {
    // Retention: keep the 14 newest backups, never delete one under 30 days.
    // Runs as ExecStartPost of planora-backup.service after each daily run.
    const result = await pruneBackups(config.backupDirectory)
    console.log(`Retenção de backups em ${result.directory}: mantidos ${result.kept}, ` +
      `removidos ${result.deleted.length}${result.skipped ? `, preservados por idade ${result.skipped}` : ''}.`)
    for (const name of result.deleted) console.log('  removido: ' + name)
  } else if (command === 'verify') {
    if (!file) throw new Error('Informe o arquivo de backup criptografado.')
    await verifyEncryptedBackup(file, key)
    console.log('Backup íntegro, autenticado e restaurável:', resolve(file))
  } else if (command === 'restore') {
    if (!file || !target) throw new Error('Uso: restore arquivo-criptografado novo-caminho.sqlite')
    const destination = resolve(target)
    if (destination === config.databasePath) {
      throw new Error('Não é permitido restaurar diretamente sobre o banco configurado. Pare a API e restaure para um arquivo novo.')
    }
    const result = await restoreEncryptedBackup(file, target, key)
    console.log('Cópia restaurada e validada em:', result.path)
    console.log('Com a API parada, confira a cópia e só então faça a troca operacional do banco.')
  } else {
    throw new Error('Uso: setup | create [arquivo] | prune | verify arquivo | restore arquivo novo-caminho.sqlite')
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Falha no backup')
  process.exitCode = 1
})
