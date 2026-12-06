import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { hashPassword } from '../server/password.mjs'
import { createTotpSecret, encryptSecret, generateTotpCode, recoveryCodeHash, createRecoveryCodes } from '../server/mfa.mjs'
import { createMfaRecoveryRequest, executeMfaRecoveryRequest } from '../server/mfa-recovery.mjs'

const execFileAsync = promisify(execFile)
const PASSWORD = 'correct-horse-battery-test!'
const KEY = randomBytes(32)

async function insertUser(db, email, role = 'superadmin', withMfa = false) {
  const id = randomUUID(), now = Date.now()
  db.prepare('INSERT INTO users(id,email,password_hash,created_at,password_changed_at,role,platform_role) VALUES (?,?,?,?,?,?,?)')
    .run(id, email, await hashPassword(PASSWORD), now, now, role, role === 'superadmin' ? 'owner' : 'viewer')
  let secret = null, recoveryCodes = []
  if (withMfa) {
    secret = createTotpSecret()
    db.prepare('UPDATE users SET mfa_secret_cipher = ? WHERE id = ?')
      .run(encryptSecret(secret, KEY), id)
    recoveryCodes = createRecoveryCodes()
    const insert = db.prepare('INSERT INTO recovery_codes(user_id, code_hash) VALUES (?, ?)')
    for (const code of recoveryCodes) insert.run(id, recoveryCodeHash(code, KEY))
  }
  return { id, email, secret, recoveryCodes }
}

function totp(secret) { return generateTotpCode(secret, Math.floor(Date.now() / 30000)) }

async function fixture(t, { minWaitMs = 0 } = {}) {
  const config = { mode: 'test', origin: 'http://localhost:5173', encryptionKey: KEY,
    trustedProxyIp: '', mfaRecoveryMinWaitMs: minWaitMs }
  const db = openDatabase(':memory:')
  const server = createApiServer({ config, db })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close() })
  const base = 'http://127.0.0.1:' + server.address().port
  async function request(route, body, cookie) {
    const headers = body === undefined ? {} : { origin: config.origin, 'content-type': 'application/json' }
    if (cookie) headers.cookie = cookie
    const response = await fetch(base + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers, body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: response.status, payload: await response.json().catch(() => null),
      cookie: response.headers.get('set-cookie')?.split(';')[0] }
  }
  async function signIn(user) {
    const code = user.secret ? totp(user.secret) : undefined
    const login = await request('/api/auth/login', { email: user.email, password: PASSWORD, code })
    assert.equal(login.status, 200, JSON.stringify(login.payload))
    return { ...user, cookie: login.cookie }
  }
  return { db, config, request, signIn }
}

test('CLI request opens a pending request and disables nothing', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'planora-mfa-recovery-'))
  const dbPath = join(dir, 'planora-auth.sqlite')
  const db = openDatabase(dbPath)
  const target = await insertUser(db, 'target@example.com', 'user', true)
  const requester = await insertUser(db, 'requester@example.com', 'superadmin', false)
  db.close()
  const env = { ...process.env, NODE_ENV: 'test', APP_ORIGIN: 'http://localhost:5173',
    AUTH_DATABASE_PATH: dbPath, MFA_ENCRYPTION_KEY: KEY.toString('hex') }
  const out = await execFileAsync('node', ['server/cli.mjs', 'disable-mfa', 'target@example.com',
    '--requested-by', 'requester@example.com', '--reason', 'lost phone'], { cwd: process.cwd(), env })
  const id = out.stdout.match(/Solicitação de recuperação criada: (\S+)/)?.[1]
  assert.ok(id, out.stdout)
  const check = openDatabase(dbPath)
  t.after(() => check.close())
  const row = check.prepare('SELECT * FROM mfa_recovery_requests WHERE id = ?').get(id)
  assert.equal(row.status, 'pending')
  assert.equal(row.target_user_id, target.id)
  assert.equal(row.requested_by, requester.id)
  assert.equal(row.reason, 'lost phone')
  // Nothing was disabled by step 1.
  assert.ok(check.prepare('SELECT mfa_secret_cipher FROM users WHERE id = ?').get(target.id).mfa_secret_cipher)
  assert.equal(check.prepare('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ?').get(target.id).n, 10)
  assert.equal(check.prepare("SELECT COUNT(*) AS n FROM auth_audit WHERE event = 'auth.mfa_recovery_requested'").get().n, 1)
})

test('approval before the minimum wait is rejected', async t => {
  // No mfaRecoveryMinWaitMs in config: the 15-minute default applies.
  const config = { mode: 'test', origin: 'http://localhost:5173', encryptionKey: KEY, trustedProxyIp: '' }
  const db = openDatabase(':memory:')
  const server = createApiServer({ config, db })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close() })
  const base = 'http://127.0.0.1:' + server.address().port
  async function request(route, body, cookie) {
    const headers = body === undefined ? {} : { origin: config.origin, 'content-type': 'application/json' }
    if (cookie) headers.cookie = cookie
    const response = await fetch(base + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers, body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: response.status, payload: await response.json().catch(() => null),
      cookie: response.headers.get('set-cookie')?.split(';')[0] }
  }
  const target = await insertUser(db, 'target2@example.com', 'user', true)
  const requester = await insertUser(db, 'requester2@example.com', 'superadmin', false)
  const approver = await insertUser(db, 'approver2@example.com', 'superadmin', true)
  const req = createMfaRecoveryRequest(db, { targetUserId: target.id, requestedBy: requester.id })
  const login = await request('/api/auth/login', { email: approver.email, password: PASSWORD, code: totp(approver.secret) })
  assert.equal(login.status, 200)
  const attempt = await request(`/api/admin/mfa-recovery/${req.id}/approve`,
    { password: PASSWORD, code: approver.recoveryCodes[0] }, login.cookie)
  assert.equal(attempt.status, 409)
  assert.equal(attempt.payload.code, 'MFA_RECOVERY_TOO_SOON')
  assert.equal(db.prepare('SELECT status FROM mfa_recovery_requests WHERE id = ?').get(req.id).status, 'pending')
})

test('approver must differ from requester and target, and must re-authenticate', async t => {
  const { db, request, signIn } = await fixture(t)
  const target = await insertUser(db, 'target3@example.com', 'superadmin', true)
  const requester = await insertUser(db, 'requester3@example.com', 'superadmin', true)
  const approver = await insertUser(db, 'approver3@example.com', 'superadmin', true)
  const req = createMfaRecoveryRequest(db, { targetUserId: target.id, requestedBy: requester.id })
  const path = `/api/admin/mfa-recovery/${req.id}/approve`

  const requesterSession = await signIn(requester)
  const selfRequest = await request(path, { password: PASSWORD, code: requester.recoveryCodes[0] }, requesterSession.cookie)
  assert.equal(selfRequest.status, 403)
  assert.equal(selfRequest.payload.code, 'MFA_RECOVERY_SAME_APPROVER')

  const targetSession = await signIn(target)
  const selfTarget = await request(path, { password: PASSWORD, code: target.recoveryCodes[0] }, targetSession.cookie)
  assert.equal(selfTarget.status, 403)
  assert.equal(selfTarget.payload.code, 'MFA_RECOVERY_SELF_APPROVAL')

  const approverSession = await signIn(approver)
  const wrongPassword = await request(path, { password: 'wrong-password-123!', code: approver.recoveryCodes[0] }, approverSession.cookie)
  assert.equal(wrongPassword.status, 401)
  const wrongCode = await request(path, { password: PASSWORD, code: '000000' }, approverSession.cookie)
  assert.equal(wrongCode.status, 401)
  assert.equal(db.prepare('SELECT status FROM mfa_recovery_requests WHERE id = ?').get(req.id).status, 'pending')
})

test('full flow: approve then execute clears MFA, codes and sessions', async t => {
  const { db, request, signIn } = await fixture(t)
  const target = await insertUser(db, 'target4@example.com', 'user', true)
  const requester = await insertUser(db, 'requester4@example.com', 'superadmin', false)
  const approver = await insertUser(db, 'approver4@example.com', 'superadmin', true)
  await signIn(target)
  assert.ok(db.prepare('SELECT 1 FROM sessions WHERE user_id = ?').get(target.id))
  const req = createMfaRecoveryRequest(db, { targetUserId: target.id, requestedBy: requester.id })

  const approverSession = await signIn(approver)
  // Login consumed the current TOTP step, so approve with a recovery code.
  const approved = await request(`/api/admin/mfa-recovery/${req.id}/approve`,
    { password: PASSWORD, code: approver.recoveryCodes[0] }, approverSession.cookie)
  assert.equal(approved.status, 200, JSON.stringify(approved.payload))
  assert.equal(approved.payload.request.status, 'approved')
  assert.equal(approved.payload.request.approvedBy, approver.id)

  const executed = executeMfaRecoveryRequest(db, { id: req.id })
  assert.equal(executed.executed, true)
  assert.equal(executed.request.status, 'executed')
  const row = db.prepare('SELECT mfa_secret_cipher FROM users WHERE id = ?').get(target.id)
  assert.equal(row.mfa_secret_cipher, null)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ?').get(target.id).n, 0)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?').get(target.id).n, 0)
  for (const event of ['auth.mfa_recovery_requested', 'auth.mfa_recovery_approved', 'auth.mfa_recovery_executed']) {
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM auth_audit WHERE event = ?').get(event).n, 1, event)
  }
  const list = await request('/api/admin/mfa-recovery', undefined, approverSession.cookie)
  assert.equal(list.status, 200)
  assert.equal(list.payload.requests[0].status, 'executed')
  assert.equal(list.payload.requests[0].targetEmail, 'target4@example.com')
})

test('cancelled and expired requests cannot be approved', async t => {
  const { db, request, signIn } = await fixture(t)
  const target = await insertUser(db, 'target5@example.com', 'user', true)
  const requester = await insertUser(db, 'requester5@example.com', 'superadmin', false)
  const approver = await insertUser(db, 'approver5@example.com', 'superadmin', true)
  const approverSession = await signIn(approver)

  const cancelled = createMfaRecoveryRequest(db, { targetUserId: target.id, requestedBy: requester.id })
  const cancel = await request(`/api/admin/mfa-recovery/${cancelled.id}/cancel`, {}, approverSession.cookie)
  assert.equal(cancel.status, 200)
  assert.equal(cancel.payload.request.status, 'cancelled')
  const afterCancel = await request(`/api/admin/mfa-recovery/${cancelled.id}/approve`,
    { password: PASSWORD, code: approver.recoveryCodes[0] }, approverSession.cookie)
  assert.equal(afterCancel.status, 409)
  assert.equal(afterCancel.payload.code, 'MFA_RECOVERY_NOT_PENDING')

  const stale = createMfaRecoveryRequest(db, { targetUserId: target.id, requestedBy: requester.id })
  db.prepare('UPDATE mfa_recovery_requests SET expires_at = ? WHERE id = ?').run(Date.now() - 1000, stale.id)
  const afterExpiry = await request(`/api/admin/mfa-recovery/${stale.id}/approve`,
    { password: PASSWORD, code: approver.recoveryCodes[1] }, approverSession.cookie)
  assert.equal(afterExpiry.status, 409)
  assert.equal(db.prepare('SELECT status FROM mfa_recovery_requests WHERE id = ?').get(stale.id).status, 'expired')
})
