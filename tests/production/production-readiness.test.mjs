import test from "node:test"
import assert from "node:assert/strict"
import { randomBytes, randomUUID } from "node:crypto"
import { readConfig } from "../../server/config.mjs"
import { requestIp } from "../../server/store.mjs"
import { createApiServer } from "../../server/app.mjs"
import { openDatabase } from "../../server/db.mjs"
import { hashPassword } from "../../server/password.mjs"
import { generateTotpCode } from "../../server/mfa.mjs"
import { smokeProduction, validateProductionOrigin } from "../../scripts/production-smoke.mjs"

function productionConfig(extra = {}) {
  return {
    NODE_ENV: "production",
    APP_ORIGIN: "https://planora.example.test",
    AUTH_HOST: "127.0.0.1",
    AUTH_PORT: "8787",
    AUTH_TRUSTED_PROXY_IP: "127.0.0.1",
    MFA_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
    ...extra,
  }
}
function secureResponse(status, text, type = "application/json", overrides = {}) {
  return new Response(text, {
    status,
    headers: {
      "content-type": type,
      "cache-control": "no-store",
      "strict-transport-security": "max-age=31536000; includeSubDomains",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
      ...overrides,
    },
  })
}

test("production configuration refuses insecure origins, proxy configuration and invalid keys", () => {
  const config = readConfig(productionConfig())
  assert.equal(config.mode, "production")
  assert.equal(config.origin, "https://planora.example.test")
  assert.equal(config.trustedProxyIp, "127.0.0.1")
  for (const overrides of [
    { APP_ORIGIN: "http://planora.example.test" },
    { APP_ORIGIN: "https://planora.example.test/" },
    { APP_ORIGIN: "https://planora.example.test/login" },
    { APP_ORIGIN: "javascript:alert(1)" },
    { AUTH_HOST: "0.0.0.0" },
    { AUTH_HOST: "::" },
    { AUTH_HOST: "203.0.113.10" },
    { AUTH_TRUSTED_PROXY_IP: "" },
    { AUTH_TRUSTED_PROXY_IP: "spoofed.proxy.invalid" },
    { AUTH_PORT: "0" },
    { AUTH_PORT: "99999" },
    { MFA_ENCRYPTION_KEY: "weak" },
  ]) {
    assert.throws(() => readConfig(productionConfig(overrides)),
      "unsafe production config unexpectedly accepted " + JSON.stringify(overrides))
  }
})

test("trusted proxy forwarding is accepted only when actual socket IP matches", () => {
  const config = readConfig(productionConfig())
  assert.equal(requestIp({
    socket: { remoteAddress: "198.51.100.20" },
    headers: { "x-real-ip": "192.0.2.15" },
  }, config), "198.51.100.20")
  assert.equal(requestIp({
    socket: { remoteAddress: "127.0.0.1" },
    headers: { "x-real-ip": "203.0.113.20" },
  }, config), "203.0.113.20")
  assert.equal(requestIp({
    socket: { remoteAddress: "127.0.0.1" },
    headers: { "x-real-ip": "not-an-ip" },
  }, config), "127.0.0.1")
})

test("production API returns HSTS, non-cacheable responses and Secure __Host cookies", async t => {
  const config = readConfig(productionConfig())
  const db = openDatabase(":memory:")
  const now = Date.now(), id = randomUUID()
  const password = "production-fixture-password-strong!"
  db.prepare("INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,'superadmin',?,?)")
    .run(id, "prod-fixture@example.test", await hashPassword(password), now, now)
  const server = createApiServer({ config, db })
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve))
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    db.close()
  })
  const base = "http://127.0.0.1:" + server.address().port
  const health = await fetch(base + "/api/health")
  assert.equal(health.status, 200)
  assert.equal((await health.json()).ok, true)
  assert.match(health.headers.get("strict-transport-security"), /max-age=31536000/)
  assert.equal(health.headers.get("cache-control"), "no-store")
  assert.equal(health.headers.get("x-frame-options"), "DENY")
  assert.equal(health.headers.get("x-content-type-options"), "nosniff")
  assert.match(health.headers.get("content-security-policy"), /frame-ancestors 'none'/)

  const denied = await fetch(base + "/api/admin/overview")
  assert.equal(denied.status, 401)
  assert.equal((await denied.json()).code, "UNAUTHENTICATED")
  const csrf = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers: { Origin: "https://attacker.example", "Content-Type": "application/json" },
    body: JSON.stringify({ email: "prod-fixture@example.test", password }),
  })
  assert.equal(csrf.status, 403)
  const login = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers: { Origin: config.origin, "Content-Type": "application/json" },
    body: JSON.stringify({ email: "prod-fixture@example.test", password }),
  })
  assert.equal(login.status, 200)
  const cookie = login.headers.get("set-cookie") || ""
  assert.match(cookie, /^__Host-planora_session=/)
  assert.match(cookie, /; Path=\//)
  assert.match(cookie, /; HttpOnly/)
  assert.match(cookie, /; SameSite=Strict/)
  assert.match(cookie, /; Secure/)
  assert.ok(!cookie.includes("Domain="))
  const parsed = cookie.split(";")[0]
  const blocked = await fetch(base + "/api/admin/overview", { headers: { Cookie: parsed } })
  assert.equal(blocked.status, 403)
  assert.equal((await blocked.json()).code, "MFA_ENROLLMENT_REQUIRED")
  const preEnrollment = await fetch(base + '/api/auth/me', {headers:{Cookie:parsed}})
  assert.equal((await preEnrollment.json()).user.mustEnrollMfa, true)
  const begin = await fetch(base + '/api/auth/mfa/start', {
    method:'POST', headers:{Origin:config.origin, 'Content-Type':'application/json',Cookie:parsed},
    body:JSON.stringify({password}),
  })
  assert.equal(begin.status,200)
  const {secret} = await begin.json()
  const confirm = await fetch(base + '/api/auth/mfa/confirm', {
    method:'POST', headers:{Origin:config.origin, 'Content-Type':'application/json',Cookie:parsed},
    body:JSON.stringify({code:generateTotpCode(secret,Math.floor(Date.now()/30000))}),
  })
  assert.equal(confirm.status,200)
  const newCookie=confirm.headers.get('set-cookie').split(';')[0]
  const overview = await fetch(base + "/api/admin/overview", { headers: { Cookie: newCookie } })
  assert.equal(overview.status, 200)
  assert.equal(overview.headers.get("cache-control"), "no-store")
  const noDisable=await fetch(base+'/api/auth/mfa/disable',{
    method:'POST',headers:{Origin:config.origin,'Content-Type':'application/json',Cookie:newCookie},
    body:JSON.stringify({password,code:generateTotpCode(secret,Math.floor(Date.now()/30000))}),
  })
  assert.equal(noDisable.status,403)
  assert.equal((await noDisable.json()).code,'MFA_MANDATORY')
})

test("read-only smoke validates response shape without mutating any company", async () => {
  const calls = []
  const mockFetch = async (url, options) => {
    calls.push({ url, options })
    if (url.endsWith("/api/health")) return secureResponse(200, JSON.stringify({ ok: true }))
    if (url.endsWith("/api/auth/me")) return secureResponse(401, JSON.stringify({ code: "UNAUTHENTICATED" }))
    return secureResponse(200, "<!doctype html><html><body>Planora</body></html>", "text/html")
  }
  const result = await smokeProduction("https://planora.example.test", mockFetch)
  assert.deepEqual(result.map(r => r.status), [200, 401, 200])
  assert.equal(calls.length, 3)
  assert.ok(calls.every(c => c.options.method === "GET" && c.options.redirect === "manual"))
  assert.ok(calls.every(c => !c.options.body && !c.options.headers))
})

test("production smoke refuses HTTP, path origins, missing TLS protections or redirects", async () => {
  for (const input of [
    "http://planora.example.test",
    "https://planora.example.test/",
    "https://planora.example.test/login",
    "https://user:pass@planora.example.test",
    "not-a-url",
  ]) {
    assert.throws(() => validateProductionOrigin(input))
  }
  for (const response of [
    secureResponse(302, "redirect"),
    secureResponse(200, JSON.stringify({ ok: true }), "application/json",
      { "strict-transport-security": "max-age=0" }),
    secureResponse(200, JSON.stringify({ ok: true }), "application/json",
      { "content-security-policy": "default-src 'self'" }),
    secureResponse(200, JSON.stringify({ ok: false })),
  ]) {
    await assert.rejects(smokeProduction("https://planora.example.test", async () => response))
  }
})
