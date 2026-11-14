import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseTotpSetup,createTotpQrDataUrl} from '../src/totp-qr.mjs';
const valid='otpauth://totp/Planora%3Atest%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=Planora&algorithm=SHA1&digits=6&period=30';
test('authenticator QR is generated offline from a valid Planora otpauth URI',()=>{
 assert.equal(parseTotpSetup(valid)?.secret,'JBSWY3DPEHPK3PXP');
 const img=createTotpQrDataUrl(valid);
 assert.match(img,/^data:image\/gif;base64,[a-zA-Z0-9+/=]+$/);
 assert.ok(img.length>1000);
 assert.doesNotMatch(img,/https?:\/\/|api\.qrserver|chart\.googleapis/i);
});
test('reject malicious or unsupported otpauth setup values',()=>{
 for(const uri of [
  'https://example.com/?secret=JBSWY3DPEHPK3PXP',
  'otpauth://hotp/Planora?secret=JBSWY3DPEHPK3PXP&issuer=Planora',
  'otpauth://totp/Planora?secret=BAD&issuer=Planora',
  'otpauth://totp/Planora?secret=JBSWY3DPEHPK3PXP&issuer=Other',
  valid+'&digits=8',valid+'&period=60',valid+'&algorithm=SHA256'
 ])assert.equal(parseTotpSetup(uri),null,uri);
});
test('skip flow and local QR component are wired into platform console',()=>{
 const main=readFileSync(new URL('../src/PlatformDashboard.tsx',import.meta.url),'utf8');
 const shell=readFileSync(new URL('../src/PlatformShell.tsx',import.meta.url),'utf8');
 const settings=readFileSync(new URL('../src/PlatformTotpSetup.tsx',import.meta.url),'utf8');
 assert.match(main,/\/api\/platform\/skip-mfa/);
 assert.match(main,/Pular por enquanto/);
 assert.match(main,/mfaLimited=\{limited\}/);
 assert.match(shell,/\/app\/autenticador/);
 assert.match(shell,/Configurar agora/);
 assert.match(settings,/createTotpQrDataUrl/);
 assert.match(settings,/alt="QR Code TOTP/);
 assert.doesNotMatch(settings,/\blocalStorage\b|\bsessionStorage\b/);
});
