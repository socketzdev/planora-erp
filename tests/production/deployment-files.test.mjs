import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"

const fixture = async path => readFile(new URL("../../" + path, import.meta.url), "utf8")

test("production templates keep API loopback and browser/API on the same TLS origin", async () => {
  const caddy = await fixture("deploy/Caddyfile.example")
  assert.match(caddy, /reverse_proxy\s+127\.0\.0\.1:8787/)
  assert.match(caddy, /header_up X-Real-IP \{remote_host\}/)
  assert.match(caddy, /Strict-Transport-Security\s+"max-age=31536000"/)
  assert.match(caddy, /Content-Security-Policy.*frame-ancestors 'none'/)
  // The modal's published photo uses this exact, narrowly scoped CDN.
  // Other remote images and scripts remain blocked by the production CSP.
  assert.match(caddy, /img-src 'self' data: https:\/\/images\.unsplash\.com;/)
  assert.match(caddy, /script-src 'self'/)
  assert.match(caddy, /@api path \/api\/\*/)
  assert.match(caddy, /root \* \/srv\/planora\/dist/)
  // /api/metrics is loopback-only at the proxy: proxied from 127.0.0.1/::1,
  // 403 for everyone else. The API port itself must never be exposed.
  assert.match(caddy, /@metrics path \/api\/metrics/)
  assert.match(caddy, /remote_host 127\.0\.0\.1 ::1/)
  assert.match(caddy, /respond 403/)
  assert.doesNotMatch(caddy, /Access-Control-Allow-Origin\s+\*/)
})

test("service and env templates restrict production API privileges and persistence", async () => {
  const api = await fixture("deploy/planora-api.service")
  const env = await fixture("deploy/planora.env.production.example")
  assert.match(api, /User=planora/)
  assert.match(api, /NoNewPrivileges=true/)
  assert.match(api, /ProtectSystem=strict/)
  assert.match(api, /ProtectHome=true/)
  assert.match(api, /UMask=0077/)
  assert.match(api, /StateDirectory=planora/)
  assert.match(api, /ReadWritePaths=\/var\/lib\/planora/)
  assert.match(env, /NODE_ENV=production/)
  assert.match(env, /APP_ORIGIN=https:\/\//)
  assert.match(env, /AUTH_HOST=127\.0\.0\.1/)
  assert.match(env, /AUTH_TRUSTED_PROXY_IP=127\.0\.0\.1/)
  assert.match(env, /AUTH_DATABASE_PATH=\/var\/lib\/planora\/planora\.sqlite/)
  assert.match(env, /MFA_ENCRYPTION_KEY=REPLACE_WITH_64_HEX/)
  assert.match(env, /BACKUP_ENCRYPTION_KEY=REPLACE_WITH_DIFFERENT_64_HEX/)
  assert.ok(!/^(MFA_ENCRYPTION_KEY|BACKUP_ENCRYPTION_KEY)=[a-f0-9]{64}$/mi.test(env),
    "never commit actual encryption keys to example templates")
})

test("daily backup unit exists but intentionally does not claim offsite replication", async () => {
  const service = await fixture("deploy/planora-backup.service")
  const timer = await fixture("deploy/planora-backup.timer")
  assert.match(service, /Type=oneshot/)
  assert.match(service, /User=planora/)
  assert.match(service, /backup-cli\.mjs create/)
  // Retention runs after every successful daily backup.
  assert.match(service, /ExecStartPost=.*backup-cli\.mjs prune/)
  assert.match(timer, /OnCalendar=/)
  assert.match(timer, /Persistent=true/)
})
