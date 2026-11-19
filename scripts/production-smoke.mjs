// Read-only HTTPS release smoke test. NEVER sends credentials or mutating requests.
// Usage: npm run smoke:production -- https://your-domain.example
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"

export function validateProductionOrigin(value) {
  if (typeof value !== "string") throw new Error("Production origin is required")
  let url
  try { url = new URL(value) }
  catch { throw new Error("Invalid production URL") }
  if (url.protocol !== "https:" || url.origin !== value || url.username || url.password) {
    throw new Error("Only an exact HTTPS origin without credentials, paths or trailing slash is allowed")
  }
  return url.origin
}

function ensure(condition, message) {
  if (!condition) throw new Error("Production smoke failed: " + message)
}
function securityHeaders(response, endpoint) {
  const headers = response.headers
  ensure(headers.get("x-content-type-options") === "nosniff", endpoint + ": X-Content-Type-Options missing")
  ensure((headers.get("x-frame-options") ?? "").toUpperCase() === "DENY", endpoint + ": frame protection missing")
  const hsts = headers.get("strict-transport-security") ?? ""
  const maxAge = /(?:^|;)\s*max-age=(\d+)/i.exec(hsts)?.[1]
  ensure(Number(maxAge) >= 31536000, endpoint + ": HTTPS HSTS must cover one year")
  ensure((headers.get("content-security-policy") ?? "").includes("frame-ancestors 'none'"),
    endpoint + ": CSP frame-ancestors missing")
}

export async function smokeProduction(origin, fetchImpl = fetch) {
  const base = validateProductionOrigin(origin)
  const results = []
  const endpoints = [
    { route: "/api/health", status: 200, type: "api" },
    { route: "/api/auth/me", status: 401, type: "unauth" },
    { route: "/", status: 200, type: "frontend" },
  ]
  for (const entry of endpoints) {
    const response = await fetchImpl(base + entry.route, {
      method: "GET", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(10_000),
    })
    ensure(response.status === entry.status, entry.route + ": expected " + entry.status + ", got " + response.status)
    securityHeaders(response, entry.route)
    if (entry.type !== "frontend") {
      ensure((response.headers.get("cache-control") ?? "").includes("no-store"),
        entry.route + ": private API response is cacheable")
    }
    if (entry.type === "api") {
      ensure((response.headers.get("content-type") ?? "").includes("application/json"), "health is not JSON")
      const body = await response.json()
      ensure(body?.ok === true, "API/database health check did not return ok")
    } else if (entry.type === "unauth") {
      const body = await response.json()
      ensure(body?.code === "UNAUTHENTICATED", "anonymous auth access did not fail closed")
    } else {
      ensure((response.headers.get("content-type") ?? "").includes("text/html"), "SPA root is not HTML")
      const body = await response.text()
      ensure(body.includes("<html") && body.includes("</html>"), "SPA root did not serve an HTML document")
    }
    results.push({ route: entry.route, status: response.status, secure: true })
  }
  return results
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  smokeProduction(process.argv[2] ?? process.env.APP_ORIGIN).then(results => {
    for (const result of results) console.log("PASS", result.route, result.status, "security headers")
    console.log("PRODUCTION_SMOKE_PASS: " + results.length + " read-only HTTPS checks")
  }).catch(error => {
    console.error(error instanceof Error ? error.message : "Production smoke failed")
    process.exitCode = 1
  })
}
