import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
import { stdin, stdout } from 'node:process'
import { loadLocalEnv, readConfig } from './config.mjs'
import { openDatabase } from './db.mjs'
import { hashPassword, validatePassword } from './password.mjs'
import { normalizeEmail, audit, revokeAllSessions } from './store.mjs'
import { inTransaction } from './db.mjs'
import { invalidateOwnerPlatformInvitations, invalidateRecipientPlatformInvitations } from './platform-invitations.mjs'

function usage() {
  console.log(`Planora login administration
  node server/cli.mjs setup
  node server/cli.mjs create-user email@example.com
  node server/cli.mjs reset-password email@example.com
  node server/cli.mjs disable-mfa email@example.com
  node server/cli.mjs grant-superadmin email@example.com
  node server/cli.mjs revoke-superadmin email@example.com

Passwords are never passed as command line arguments.`)
}

async function hiddenPrompt(prompt) {
  if (!stdin.isTTY || !stdin.setRawMode) throw new Error('Use um terminal interativo para inserir senhas sem eco.')
  stdout.write(prompt)
  return new Promise((resolve, reject) => {
    let value = ''
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')
    function finish(error = null) {
      stdin.off('data', readKey)
      stdin.setRawMode(false)
      stdin.pause()
      stdout.write('\n')
      if (error) reject(error)
      else resolve(value)
    }
    function readKey(data) {
      for (const char of data) {
        if (char === '\u0003') { finish(new Error('Cancelado.')); return }
        if (char === '\r' || char === '\n') { finish(); return }
        if (char === '\u007f' || char === '\b') { value = value.slice(0, -1); continue }
        if (char >= ' ' && char !== '\u007f' && value.length < 1024) value += char
      }
    }
    stdin.on('data', readKey)
  })
}

async function askNewPassword() {
  const first = await hiddenPrompt('Nova senha (12 a 128 caracteres): ')
  validatePassword(first)
  const second = await hiddenPrompt('Confirme a senha: ')
  if (first !== second) throw new Error('As senhas são diferentes.')
  return first
}

async function main() {
  const [command, rawEmail] = process.argv.slice(2)
  if (command === 'setup') {
    if (existsSync('.env')) throw new Error('O arquivo .env já existe. Nenhuma chave foi substituída.')
    const key = randomBytes(32).toString('hex')
    const contents = `NODE_ENV=development\nAPP_ORIGIN=http://localhost:5173\nAUTH_HOST=127.0.0.1\nAUTH_PORT=8787\nAUTH_DATABASE_PATH=./data/planora-auth.sqlite\nMFA_ENCRYPTION_KEY=${key}\n`
    writeFileSync('.env', contents, { flag: 'wx', mode: 0o600 })
    console.log('Arquivo .env criado com permissão restrita. Guarde uma cópia segura da chave MFA.')
    console.log('Próximo passo: npm run auth:create -- seu@email.com')
    return
  }
  if (!['create-user', 'reset-password', 'disable-mfa', 'grant-superadmin', 'revoke-superadmin'].includes(command)) { usage(); process.exitCode = 1; return }
  const email = normalizeEmail(rawEmail)
  if (!email) throw new Error('Informe um e-mail válido como argumento.')
  loadLocalEnv()
  const config = readConfig()
  const db = openDatabase(config.databasePath)
  try {
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email)
    if (command === 'create-user') {
      if (existing) throw new Error('Essa conta já existe.')
      const password = await askNewPassword()
      const encoded = await hashPassword(password)
      const id = randomUUID()
      const now = Date.now()
      inTransaction(db, () => {
        db.prepare('INSERT INTO users(id, email, password_hash, created_at, password_changed_at) VALUES (?, ?, ?, ?, ?)')
          .run(id, email, encoded, now, now)
        audit(db, 'auth.user_created', id)
      })
      console.log(`Conta criada: ${email}. A senha não foi registrada nos logs.`)
      return
    }
    if (!existing) throw new Error('Conta não encontrada.')
    if (command === 'grant-superadmin' || command === 'revoke-superadmin') {
      const role = command === 'grant-superadmin' ? 'superadmin' : 'user'
      inTransaction(db, () => {
        const target = db.prepare('SELECT role, platform_role, active FROM users WHERE id=?').get(existing.id)
        if (command === 'revoke-superadmin' && target?.role === 'superadmin' &&
            target.platform_role === 'owner' && target.active === 1 &&
            db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='superadmin' AND platform_role='owner' AND active=1").get().n <= 1)
          throw new Error('Não é permitido revogar o último proprietário administrativo ativo.')
        db.prepare("UPDATE users SET role=?, platform_role=CASE WHEN ?='superadmin' THEN 'owner' ELSE 'viewer' END WHERE id=?")
          .run(role,role,existing.id)
        const count=(command === 'revoke-superadmin'
          ? invalidateOwnerPlatformInvitations(db,existing.id,null,'operator_revoke') : 0) +
          invalidateRecipientPlatformInvitations(db,email,null,'operator_role_change')
        if (count > 0)
          audit(db,'auth.platform_invites_invalidated_by_operator',existing.id)
        revokeAllSessions(db, existing.id)
        audit(db, command === 'grant-superadmin' ? 'auth.role_granted' : 'auth.role_revoked', existing.id)
      })
      console.log('Permissão atualizada para ' + role + '. Sessões anteriores revogadas.')
      return
    }
    if (command === 'reset-password') {
      const password = await askNewPassword()
      const encoded = await hashPassword(password)
      inTransaction(db, () => {
        db.prepare('UPDATE users SET password_hash = ?, password_changed_at = ? WHERE id = ?')
          .run(encoded, Date.now(), existing.id)
        revokeAllSessions(db, existing.id)
        const target=db.prepare('SELECT role,platform_role FROM users WHERE id=?').get(existing.id)
        if (target?.role === 'superadmin' && target.platform_role === 'owner' &&
            invalidateOwnerPlatformInvitations(db,existing.id,null,'operator_password_reset') > 0)
          audit(db,'auth.platform_invites_invalidated_by_operator',existing.id)
        audit(db, 'auth.password_reset_by_operator', existing.id)
      })
      console.log('Senha alterada; todas as sessões foram encerradas.')
      return
    }
    // Offline emergency recovery only; must not be exposed as an HTTP route.
    inTransaction(db, () => {
      db.prepare(`UPDATE users SET mfa_secret_cipher = NULL, mfa_pending_cipher = NULL,
        mfa_pending_until = NULL, mfa_last_step = -1 WHERE id = ?`).run(existing.id)
      db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(existing.id)
      revokeAllSessions(db, existing.id)
      const target=db.prepare('SELECT role,platform_role FROM users WHERE id=?').get(existing.id)
      if (target?.role === 'superadmin' && target.platform_role === 'owner' &&
          invalidateOwnerPlatformInvitations(db,existing.id,null,'operator_mfa_reset') > 0)
        audit(db,'auth.platform_invites_invalidated_by_operator',existing.id)
      audit(db, 'auth.mfa_disabled_by_operator', existing.id)
    })
    console.log('Autenticador desativado e sessões revogadas pelo operador local.')
  } finally { db.close() }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1 })
