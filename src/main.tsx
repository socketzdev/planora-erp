import { StrictMode, useState } from "react"
import { createRoot } from "react-dom/client"
import { SuperadminDashboard } from "./components/superadmin/dashboard"
import type { AdminOverview, AuthUser, Company } from "./lib/auth-client"
import "./index.css"

type Scenario = "empty" | "filled"
const parameters = new URLSearchParams(window.location.search)
const capture = parameters.get("capture") === "1"
let mode: Scenario = parameters.get("mode") === "empty" ? "empty" : "filled"

const demoUser: AuthUser = {
  id: "demo-only-user",
  email: "admin@planora.preview",
  role: "superadmin",
  mfaEnabled: false,
}
const today = new Date()
const names = [
  "Bistrô Verde", "Pizzaria Aurora", "Café Atlas", "Bella Pizza",
  "Cantina Central", "Moinho Bakery", "Vitta Kitchen", "Sabor da Vila",
  "Brisa Café", "Casa do Norte", "Ponto Gourmet", "Forno & Mesa",
  "Empório Sol", "Massas da Serra", "Canto da Praça", "Donatello Pizza",
  "Sabor & Arte",
]
const initial: Company[] = names.map((name, i) => ({
  id: "demo-company-" + i,
  name,
  phone: i % 4 === 0 ? "" : "(17) 99999-" + String(2000+i),
  platform: "food",
  status: i % 5 === 0 ? "inactive" : "active",
  createdAt: new Date(today.getFullYear(), today.getMonth() - Math.floor(i / 3), 12+i%12).getTime()
}))
let added: Company[] = []
function getCompanies(): Company[] {
  return mode === "empty" ? added : [...added, ...initial]
}
function getOverview(): AdminOverview {
  const companies = getCompanies()
  const currentMonth = new Date(today.getFullYear(), today.getMonth(), 1).getTime()
  const active = companies.filter(c => c.status === "active").length
  const months = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]
  return {
    summary: {
      totalCompanies: companies.length,
      activeCompanies: active,
      inactiveCompanies: companies.length - active,
      newThisMonth: companies.filter(c => c.createdAt >= currentMonth).length,
    },
    trend: Array.from({ length: 12 }, (_, index) => {
      const date = new Date(today.getFullYear(), today.getMonth() - 11 + index, 1)
      const until = new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime()
      const from = date.getTime()
      return {
        month: date.getFullYear() + "-" + String(date.getMonth()+1).padStart(2,"0"),
        label: months[date.getMonth()],
        total: companies.filter(c => c.createdAt < until).length,
        newCompanies: companies.filter(c => c.createdAt >= from && c.createdAt < until).length,
      }
    }),
    weeklyTrend: Array.from({ length: 7 }, (_, index) => {
      const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7))
      const start = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - (6 - index) * 7).getTime()
      const end = start + 7 * 86400000
      return {
        label: new Date(start).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }),
        newCompanies: companies.filter(c => c.createdAt >= start && c.createdAt < end).length,
      }
    }),
    platforms: [{ id: "food", name: "Planora Food", companies: companies.length }],
    companies: [...companies].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5),
  }
}

const realFetch = window.fetch.bind(window)
window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
  const path = new URL(url, window.location.href).pathname
  if (!path.startsWith("/api/")) return realFetch(input, init)
  let status = 200
  let data: unknown
  if (path === "/api/admin/overview") {
    data = getOverview()
  } else if (path === "/api/admin/companies" && (init?.method === "GET" || !init?.method)) {
    const queryParams = new URL(url, window.location.href).searchParams
    const search = (queryParams.get("search") || "").toLocaleLowerCase("pt-BR")
    const statusFilter = queryParams.get("status") || "all"
    const page = Math.max(1, Number(queryParams.get("page") || 1))
    const limit = Math.max(1, Number(queryParams.get("limit") || 20))
    const filtered = getCompanies().filter(c =>
      c.name.toLocaleLowerCase("pt-BR").includes(search) && (statusFilter === "all" || c.status === statusFilter)
    ).sort((a,b) => b.createdAt - a.createdAt)
    data = {
      companies: filtered.slice((page - 1) * limit, page * limit),
      total: filtered.length, page, limit,
      pages: Math.max(1, Math.ceil(filtered.length / limit)),
    }
  } else if (path.startsWith("/api/admin/companies/") && init?.method === "PATCH") {
    const id = decodeURIComponent(path.split("/").at(-1) || "")
    const company = getCompanies().find(c => c.id === id)
    if (!company) {
      status = 404
      data = {code:"COMPANY_NOT_FOUND",message:"Empresa não encontrada."}
    } else {
      const body = JSON.parse(String(init.body)) as {status:"active"|"inactive"}
      company.status = body.status
      data = { company }
    }
  } else if (path === "/api/admin/companies" && init?.method === "POST") {
    const body = JSON.parse(String(init.body)) as { name?: string; phone?: string }
    if (!body.name || body.name.trim().length < 3) {
      status = 400
      data = { code: "INVALID_COMPANY_NAME", message: "Informe um nome válido." }
    } else {
      const company: Company = {
        id: "demo-added-" + Date.now(),
        name: body.name.trim(),
        phone: String(body.phone ?? ""),
        platform: "food",
        status: "active",
        createdAt: Date.now(),
      }
      added.unshift(company)
      data = { company }
      status = 201
    }
  } else {
    status = 404
    data = { code: "DEMO_ONLY", message: "Prévia visual sem autenticação nem backend." }
  }
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

function VisualPreview() {
  const [selected, setSelected] = useState<Scenario>(mode)
  const [version, setVersion] = useState(0)
  function choose(next: Scenario) {
    mode = next
    added = []
    setSelected(next)
    setVersion(v => v + 1)
  }
  return <>
    <SuperadminDashboard
      key={version}
      user={demoUser}
      onLogout={async () => undefined}
      onSessionExpired={() => undefined}
      busy={false}
      logoutError=""
    />
    {!capture && (
      <div className="fixed bottom-4 right-4 z-[100] max-w-[calc(100vw-2rem)] rounded-xl border border-[#dce7de] bg-white/95 p-3 shadow-[0_12px_45px_rgba(8,40,22,.18)] backdrop-blur">
        <p className="mb-2 text-[10px] font-bold tracking-wide text-[#27704b]">PRÉVIA VISUAL · DADOS FICTÍCIOS</p>
        <div className="flex gap-2">
          <button className={"rounded-lg px-3 py-1.5 text-[11px] font-semibold "+(selected==="filled"?"bg-[#177a4f] text-white":"bg-[#edf4ee] text-[#4a6953]")} onClick={()=>choose("filled")}>Com empresas</button>
          <button className={"rounded-lg px-3 py-1.5 text-[11px] font-semibold "+(selected==="empty"?"bg-[#177a4f] text-white":"bg-[#edf4ee] text-[#4a6953]")} onClick={()=>choose("empty")}>Sem empresas</button>
        </div>
        <p className="mt-2 text-[10px] text-[#809385]">Sem login, backend ou dados reais.</p>
      </div>
    )}
  </>
}

document.title = "Planora · Prévia Visual (Demonstração)"
createRoot(document.getElementById("root")!).render(<StrictMode><VisualPreview /></StrictMode>)
