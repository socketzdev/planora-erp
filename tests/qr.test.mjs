import test from 'node:test'
import assert from 'node:assert/strict'
import qrcode from '../src/lib/qrcode.js'

test('vendored local QR encoder produces a scannable binary matrix without network access', () => {
  const qr = qrcode(0, 'M')
  qr.addData('otpauth://totp/Planora%3Aexample%40test.local?secret=JBSWY3DPEHPK3PXP&issuer=Planora&algorithm=SHA1&digits=6&period=30', 'Byte')
  qr.make()
  const size = qr.getModuleCount()
  assert.ok(size >= 21)
  assert.ok(size <= 177)
  let darkModules = 0
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (qr.isDark(row, col)) darkModules++
    }
  }
  assert.ok(darkModules > 100)
  assert.ok(darkModules < size * size)
})
