import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import { createApiServer } from '../server/app.mjs'

test('HTTP server applies bounded header, request and idle timeouts', async t => {
  const config = {
    mode: 'test', origin: 'http://localhost:5173',
    encryptionKey: randomBytes(32), trustedProxyIp: '',
  }
  const db = openDatabase(':memory:')
  const server = createApiServer({ config, db })
  assert.equal(server.headersTimeout, 15_000)
  assert.equal(server.requestTimeout, 30_000)
  assert.equal(server.timeout, 30_000)
  assert.equal(server.keepAliveTimeout, 5_000)
  assert.equal(server.maxHeadersCount, 64)
  assert.equal(server.maxRequestsPerSocket, 1_000)
  assert.ok(server.headersTimeout < server.requestTimeout)
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    db.close()
  })
  const base = 'http://127.0.0.1:' + server.address().port
  const health = await fetch(base + '/api/health')
  assert.equal(health.status, 200)
  assert.deepEqual(await health.json(), { ok: true })
  const protectedRoute = await fetch(base + '/api/admin/overview')
  assert.equal(protectedRoute.status, 401)
  assert.equal((await protectedRoute.json()).code, 'UNAUTHENTICATED')
})

test('HTTP parser does not accept ambiguous content-length plus transfer encoding', async t => {
  const { connect } = await import('node:net')
  const config = {
    mode: 'test', origin: 'http://localhost:5173',
    encryptionKey: randomBytes(32), trustedProxyIp: '',
  }
  const db = openDatabase(':memory:')
  const server = createApiServer({ config, db })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    db.close()
  })
  const socket = connect(server.address().port, '127.0.0.1')
  const result = await new Promise((resolve, reject) => {
    let data = ''
    socket.setTimeout(2000, () => reject(new Error('Unsafe ambiguous request remained open')))
    socket.on('error', reject)
    socket.on('data', chunk => {
      data += chunk.toString()
      if (data.includes('\r\n\r\n')) { socket.destroy(); resolve(data) }
    })
    socket.on('connect', () => socket.write(
      'POST /api/auth/login HTTP/1.1\r\n' +
      'Host: localhost\r\nContent-Type: application/json\r\n' +
      'Content-Length: 3\r\nTransfer-Encoding: chunked\r\n' +
      'Connection: close\r\n\r\n'
    ))
  })
  assert.match(result, /^HTTP\/1\.1 400 Bad Request/)
})
